// ─── Conversations ────────────────────────────────────────────────────────────
// The end-to-end loop of Orcha's built-in agents:
//   1. A visitor opens an agent's public chat link and sends a message.
//   2. The agent drafts a reply with Gemini (or a scripted backup).
//   3. Guardrails decide: deliver now, or hold it in the Review Queue.
//   4. A reviewer approves, edits or rejects; the result reaches the visitor.
// Every step writes AgentEvents and ActivityLogs, so the dashboard stays live.
// ──────────────────────────────────────────────────────────────────────────────

const crypto = require('crypto');
const prisma = require('../../config/prisma');
const gemini = require('../agentRuntime/gemini');
const { scriptedReply } = require('../agentRuntime/scripted');
const { decide } = require('../agentRuntime/guardrails');
const { logAudit } = require('../../utils/audit');

const err = (msg, status) => Object.assign(new Error(msg), { status });

const HISTORY_LIMIT = 12;
const MAX_MESSAGE_LENGTH = 1000;
const HANDOFF_MESSAGE = 'Thanks for your patience. A member of our team will follow up with you directly.';

// ── Helpers ─────────────────────────────────────────────────────────────────

async function recordEvent(agent, conversation, data) {
  await prisma.agentEvent.create({
    data: {
      agentId: agent.id,
      organizationId: agent.organizationId,
      channel: 'Web Chat',
      status: 'PROCESSED',
      customerName: conversation.visitorName,
      metadata: JSON.stringify({ conversationId: conversation.id, ...(data.metadata || {}) }),
      eventType: data.eventType,
      message: data.message ?? null,
      output: data.output ?? null,
      requiresReview: Boolean(data.requiresReview),
    },
  });
}

function logActivity(agentId, organizationId, eventType, message) {
  return prisma.activityLog.create({ data: { agentId, organizationId, eventType, message } }).catch(() => {});
}

/** What a visitor may see: no rejected drafts, and held drafts shown without content. */
function toPublicMessage(m) {
  return {
    id: m.id,
    role: m.role,
    content: m.status === 'PENDING_REVIEW' ? null : m.content,
    status: m.status,
    createdAt: m.createdAt,
  };
}

async function loadPublicAgent(agentId) {
  const agent = await prisma.agent.findFirst({
    where: { id: agentId, isActive: true },
    include: { organization: { select: { name: true, isActive: true } } },
  });
  if (!agent || !agent.organization.isActive) throw err('This agent is not available.', 404);
  return agent;
}

async function loadVisitorConversation(conversationId, visitorToken) {
  if (!visitorToken) throw err('Missing visitor token.', 401);
  const conversation = await prisma.conversation.findFirst({ where: { id: conversationId, visitorToken } });
  if (!conversation) throw err('Conversation not found.', 404);
  return conversation;
}

// ── Public (visitor) side ──────────────────────────────────────────────────

async function getPublicAgent(agentId) {
  const agent = await loadPublicAgent(agentId);
  return {
    id: agent.id,
    name: agent.name,
    description: agent.description,
    language: agent.language,
    type: agent.type,
    organizationName: agent.organization.name,
    aiPowered: gemini.isConfigured(),
  };
}

/** The agent the landing page links to: FEATURED_AGENT_ID, else the oldest active agent. */
async function getFeaturedAgent() {
  const preferred = process.env.FEATURED_AGENT_ID || 'agent-patient-support';
  const agent = await prisma.agent.findFirst({ where: { id: preferred, isActive: true } })
    || await prisma.agent.findFirst({ where: { isActive: true, organization: { isActive: true } }, orderBy: { createdAt: 'asc' } });
  if (!agent) throw err('No agent is available right now.', 404);
  return getPublicAgent(agent.id);
}

async function startConversation(agentId, visitorName) {
  const agent = await loadPublicAgent(agentId);
  const name = String(visitorName || '').trim().slice(0, 60) || 'Website visitor';
  const conversation = await prisma.conversation.create({
    data: {
      agentId: agent.id,
      organizationId: agent.organizationId,
      visitorName: name,
      visitorToken: crypto.randomBytes(24).toString('hex'),
    },
  });
  logActivity(agent.id, agent.organizationId, 'CONVERSATION_STARTED', `${name} started a chat with "${agent.name}".`);
  return { conversationId: conversation.id, visitorToken: conversation.visitorToken, visitorName: name };
}

async function listPublicMessages(conversationId, visitorToken) {
  const conversation = await loadVisitorConversation(conversationId, visitorToken);
  const messages = await prisma.message.findMany({
    where: { conversationId: conversation.id, status: { not: 'REJECTED' } },
    orderBy: { createdAt: 'asc' },
  });
  return { status: conversation.status, messages: messages.map(toPublicMessage) };
}

async function draftReply(agent, conversation) {
  const recent = await prisma.message.findMany({
    // Include drafts waiting for review so the agent knows it already answered.
    where: { conversationId: conversation.id, status: { in: ['DELIVERED', 'PENDING_REVIEW'] } },
    orderBy: { createdAt: 'desc' },
    take: HISTORY_LIMIT,
  });
  const history = recent.reverse();
  // Gemini expects the conversation to open with a user turn.
  while (history.length && history[0].role !== 'CUSTOMER') history.shift();
  const lastCustomer = [...history].reverse().find((m) => m.role === 'CUSTOMER');

  if (gemini.isConfigured()) {
    try {
      const result = await gemini.generateReply(agent, agent.organization.name, history);
      return { ...result, source: 'GEMINI' };
    } catch (e) {
      console.error('[agentRuntime] Gemini failed, using scripted reply:', e.message);
    }
  }
  return {
    reply: scriptedReply(agent, agent.organization.name, lastCustomer?.content),
    needsReview: false,
    reason: null,
    source: 'SCRIPTED',
  };
}

async function sendVisitorMessage(conversationId, visitorToken, content) {
  const text = String(content || '').trim();
  if (!text) throw err('Message cannot be empty.', 400);
  if (text.length > MAX_MESSAGE_LENGTH) throw err(`Message is too long (max ${MAX_MESSAGE_LENGTH} characters).`, 400);

  const conversation = await loadVisitorConversation(conversationId, visitorToken);
  if (conversation.status === 'CLOSED') throw err('This conversation has been closed.', 409);
  const agent = await loadPublicAgent(conversation.agentId);

  await prisma.message.create({ data: { conversationId: conversation.id, role: 'CUSTOMER', content: text } });
  await prisma.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: new Date() } });
  await recordEvent(agent, conversation, { eventType: 'MESSAGE_RECEIVED', message: text });
  await prisma.agent.update({
    where: { id: agent.id },
    data: { lastEventAt: new Date(), connectionStatus: 'CONNECTED', status: 'ACTIVE' },
  });

  // A human has taken over: the agent stays quiet until it is handed back.
  if (conversation.status === 'OPEN') {
    const draft = await draftReply(agent, conversation);
    const decision = decide({
      agentRequiresReview: agent.reviewRequired,
      modelNeedsReview: draft.needsReview,
      modelReason: draft.reason,
      reply: draft.reply,
      question: text,
    });

    const reply = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        role: 'AGENT',
        content: draft.reply,
        source: draft.source,
        status: decision.hold ? 'PENDING_REVIEW' : 'DELIVERED',
      },
    });
    await recordEvent(agent, conversation, {
      eventType: 'OUTPUT_GENERATED',
      message: text,
      output: draft.reply,
      requiresReview: decision.hold,
      metadata: { source: draft.source, flagReason: decision.reason },
    });

    if (decision.hold) {
      await prisma.reviewItem.create({
        data: {
          agentId: agent.id,
          organizationId: agent.organizationId,
          status: 'PENDING',
          originalOutput: draft.reply,
          flagReason: decision.reason,
          conversationId: conversation.id,
          messageId: reply.id,
        },
      });
      logActivity(agent.id, agent.organizationId, 'REVIEW_REQUESTED',
        `"${agent.name}" held a reply to ${conversation.visitorName} for review: ${decision.reason}.`);
    } else {
      await recordEvent(agent, conversation, { eventType: 'MESSAGE_SENT', output: draft.reply });
      logActivity(agent.id, agent.organizationId, 'AGENT_REPLIED', `"${agent.name}" replied to ${conversation.visitorName}.`);
    }
    await prisma.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: new Date() } });
  }

  return listPublicMessages(conversation.id, visitorToken);
}

// ── Team (authenticated) side ──────────────────────────────────────────────

async function listConversations(organizationId, query = {}) {
  const where = { organizationId };
  if (query.agentId) where.agentId = query.agentId;
  if (query.status) where.status = query.status;
  const conversations = await prisma.conversation.findMany({
    where,
    orderBy: { lastMessageAt: 'desc' },
    take: Math.min(parseInt(query.limit, 10) || 50, 100),
    include: {
      agent: { select: { id: true, name: true, type: true } },
      messages: { orderBy: { createdAt: 'desc' }, take: 1 },
      _count: { select: { messages: true } },
    },
  });
  const pending = await prisma.message.groupBy({
    by: ['conversationId'],
    where: { status: 'PENDING_REVIEW', conversationId: { in: conversations.map((c) => c.id) } },
    _count: { _all: true },
  });
  const pendingById = Object.fromEntries(pending.map((p) => [p.conversationId, p._count._all]));
  return conversations.map(({ messages, visitorToken, _count, ...c }) => ({
    ...c,
    lastMessage: messages[0] || null,
    messageCount: _count.messages,
    pendingReviews: pendingById[c.id] || 0,
  }));
}

async function getConversation(id, organizationId) {
  const conversation = await prisma.conversation.findFirst({
    where: { id, organizationId },
    include: {
      agent: { select: { id: true, name: true, type: true, reviewRequired: true } },
      messages: { orderBy: { createdAt: 'asc' } },
    },
  });
  if (!conversation) throw err('Conversation not found.', 404);
  // Attach review details to held/reviewed agent replies so the inbox can act on them.
  const reviews = await prisma.reviewItem.findMany({
    where: { conversationId: id, organizationId },
    select: { id: true, messageId: true, status: true, flagReason: true, originalOutput: true, reviewNote: true },
  });
  const reviewByMessage = Object.fromEntries(reviews.map((r) => [r.messageId, r]));
  const { visitorToken, messages, ...rest } = conversation;
  return { ...rest, messages: messages.map((m) => ({ ...m, review: reviewByMessage[m.id] || null })) };
}

async function sendHumanMessage(id, organizationId, user, content) {
  const text = String(content || '').trim();
  if (!text) throw err('Message cannot be empty.', 400);
  const conversation = await getConversation(id, organizationId);
  if (conversation.status === 'CLOSED') throw err('This conversation has been closed.', 409);
  await prisma.message.create({ data: { conversationId: id, role: 'HUMAN', content: text, source: user.name } });
  // Replying as a person takes the conversation over from the agent.
  await prisma.conversation.update({ where: { id }, data: { status: 'HANDED_OFF', lastMessageAt: new Date() } });
  logActivity(conversation.agentId, organizationId, 'HUMAN_REPLIED', `${user.name} replied to ${conversation.visitorName} directly.`);
  logAudit({ action: 'CONVERSATION_HUMAN_REPLY', actorId: user.id, organizationId, metadata: { conversationId: id } });
  return getConversation(id, organizationId);
}

async function setStatus(id, organizationId, user, status) {
  if (!['OPEN', 'HANDED_OFF', 'CLOSED'].includes(status)) throw err('Invalid status.', 400);
  const conversation = await getConversation(id, organizationId);
  await prisma.conversation.update({ where: { id }, data: { status } });
  const label = { OPEN: 'handed back to the agent', HANDED_OFF: 'taken over by a person', CLOSED: 'closed' }[status];
  logActivity(conversation.agentId, organizationId, 'CONVERSATION_UPDATED', `Chat with ${conversation.visitorName} ${label} by ${user.name}.`);
  return getConversation(id, organizationId);
}

// ── Review Queue hooks ─────────────────────────────────────────────────────
// Called by the review service when a reviewed item belongs to a live chat.

async function deliverReviewedReply(reviewItem, finalText) {
  const message = await prisma.message.update({
    where: { id: reviewItem.messageId },
    data: { content: finalText, status: 'DELIVERED' },
  });
  const conversation = await prisma.conversation.update({
    where: { id: message.conversationId },
    data: { lastMessageAt: new Date() },
  });
  const agent = await prisma.agent.findUnique({ where: { id: reviewItem.agentId } });
  await recordEvent(agent, conversation, { eventType: 'MESSAGE_SENT', output: finalText, metadata: { reviewItemId: reviewItem.id } });
}

async function withdrawReviewedReply(reviewItem) {
  const message = await prisma.message.update({ where: { id: reviewItem.messageId }, data: { status: 'REJECTED' } });
  await prisma.message.create({ data: { conversationId: message.conversationId, role: 'HUMAN', content: HANDOFF_MESSAGE, source: 'Orcha' } });
  await prisma.conversation.update({
    where: { id: message.conversationId },
    data: { status: 'HANDED_OFF', lastMessageAt: new Date() },
  });
}

module.exports = {
  getPublicAgent, getFeaturedAgent, startConversation, listPublicMessages, sendVisitorMessage,
  listConversations, getConversation, sendHumanMessage, setStatus,
  deliverReviewedReply, withdrawReviewedReply,
};
