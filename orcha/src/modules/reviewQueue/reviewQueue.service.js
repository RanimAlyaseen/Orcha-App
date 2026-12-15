const prisma = require('../../config/prisma');
const { parsePagination, buildMeta } = require('../../utils/paginate');
const { logAudit } = require('../../utils/audit');
const chat = require('../conversations/conversations.service');

const err = (msg, status) => Object.assign(new Error(msg), { status });

const logActivity = (item, message, eventType) =>
  prisma.activityLog.create({
    data: { eventType, message, agentId: item.agentId, organizationId: item.organizationId },
  }).catch(() => {});

async function listReviewItems(organizationId, query) {
  const { page, limit, skip } = parsePagination(query);
  const where = { organizationId };
  if (query.status) where.status = query.status;
  if (query.agentId) where.agentId = query.agentId;
  const [items, total] = await Promise.all([
    prisma.reviewItem.findMany({
      where, skip, take: limit, orderBy: { createdAt: 'desc' },
      include: { agent: { select: { id: true, name: true, channel: true } } },
    }),
    prisma.reviewItem.count({ where }),
  ]);
  return { items, meta: buildMeta(total, page, limit) };
}

async function getReviewItem(id, organizationId) {
  const item = await prisma.reviewItem.findFirst({
    where: { id, organizationId },
    include: { agent: { select: { id: true, name: true, channel: true } } },
  });
  if (!item) throw err('Review item not found.', 404);
  return item;
}

async function approve(id, organizationId, userId) {
  const item = await getReviewItem(id, organizationId);
  if (item.status !== 'PENDING') throw err('Only PENDING items can be approved.', 400);
  // Replies held from a live chat are delivered to the visitor straight away.
  if (item.messageId) await chat.deliverReviewedReply(item, item.originalOutput);
  const updated = await prisma.reviewItem.update({
    where: { id },
    data: { status: item.messageId ? 'SENT' : 'APPROVED', reviewedAt: new Date() },
  });
  logActivity(item, `Reply from "${item.agent.name}" approved${item.messageId ? ' and delivered' : ''}.`, 'REVIEW_APPROVED');
  logAudit({ action: 'REVIEW_APPROVED', actorId: userId, organizationId, metadata: { reviewItemId: id } });
  return updated;
}

async function reject(id, organizationId, userId, reviewNote) {
  const item = await getReviewItem(id, organizationId);
  if (item.status !== 'PENDING') throw err('Only PENDING items can be rejected.', 400);
  if (item.messageId) await chat.withdrawReviewedReply(item);
  const updated = await prisma.reviewItem.update({
    where: { id },
    data: { status: 'REJECTED', reviewNote, reviewedAt: new Date() },
  });
  logActivity(item, `Reply from "${item.agent.name}" rejected${item.messageId ? '; the chat was handed to the team' : ''}.`, 'REVIEW_REJECTED');
  logAudit({ action: 'REVIEW_REJECTED', actorId: userId, organizationId, metadata: { reviewItemId: id } });
  return updated;
}

async function edit(id, organizationId, userId, editedOutput) {
  const item = await getReviewItem(id, organizationId);
  if (!['PENDING', 'EDITED'].includes(item.status)) throw err('Only PENDING or EDITED items can be edited.', 400);
  const text = String(editedOutput || '').trim();
  if (!text) throw err('The edited reply cannot be empty.', 400);
  // For live chats, "Edit & Approve" delivers the edited text to the visitor.
  if (item.messageId) await chat.deliverReviewedReply(item, text);
  const updated = await prisma.reviewItem.update({
    where: { id },
    data: { status: item.messageId ? 'SENT' : 'EDITED', editedOutput: text, reviewedAt: new Date() },
  });
  logActivity(item, `Reply from "${item.agent.name}" edited${item.messageId ? ' and delivered' : ''}.`, 'REVIEW_EDITED');
  logAudit({ action: 'REVIEW_EDITED', actorId: userId, organizationId, metadata: { reviewItemId: id } });
  return updated;
}

async function markSent(id, organizationId, userId) {
  const item = await getReviewItem(id, organizationId);
  if (!['APPROVED', 'EDITED'].includes(item.status)) throw err('Only APPROVED or EDITED items can be marked as sent.', 400);
  const updated = await prisma.reviewItem.update({
    where: { id },
    data: { status: 'SENT' },
  });
  logAudit({ action: 'REVIEW_SENT', actorId: userId, organizationId, metadata: { reviewItemId: id } });
  return updated;
}

module.exports = { listReviewItems, getReviewItem, approve, reject, edit, markSent };
