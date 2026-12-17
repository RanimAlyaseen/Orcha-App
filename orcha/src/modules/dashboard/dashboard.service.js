const prisma = require('../../config/prisma');

async function getSummary(organizationId) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [connectedAgents, eventsToday, pendingReviews, customers, members, openConversations, conversationsToday] = await Promise.all([
    prisma.agent.count({ where: { organizationId, isActive: true, connectionStatus: 'CONNECTED' } }),
    prisma.agentEvent.count({ where: { organizationId, createdAt: { gte: today } } }),
    prisma.reviewItem.count({ where: { organizationId, status: 'PENDING' } }),
    prisma.customer.count({ where: { organizationId } }),
    prisma.membership.count({ where: { organizationId, isActive: true } }),
    prisma.conversation.count({ where: { organizationId, status: { not: 'CLOSED' } } }),
    prisma.conversation.count({ where: { organizationId, createdAt: { gte: today } } }),
  ]);
  return { connectedAgents, eventsToday, pendingReviews, customers, members, openConversations, conversationsToday };
}

async function getTasksByStatus(organizationId) {
  const statuses = ['TODO', 'IN_PROGRESS', 'DONE', 'CANCELLED'];
  const counts = await Promise.all(statuses.map(s => prisma.task.count({ where: { organizationId, status: s } })));
  const result = {};
  statuses.forEach((s, i) => { result[s] = counts[i]; });
  return result;
}

async function getEventsByType(organizationId) {
  const types = ['MESSAGE_RECEIVED', 'MESSAGE_SENT', 'TASK_STARTED', 'TASK_COMPLETED', 'OUTPUT_GENERATED', 'ERROR', 'CUSTOM'];
  const counts = await Promise.all(types.map(t => prisma.agentEvent.count({ where: { organizationId, eventType: t } })));
  return types.map((type, i) => ({ type, count: counts[i] })).filter(x => x.count > 0);
}

async function getAgentsByChannel(organizationId) {
  const channels = ['WhatsApp', 'Messenger', 'Website Chat', 'Voice', 'Email', 'Custom API', 'Demo', 'Other'];
  const counts = await Promise.all(channels.map(c => prisma.agent.count({ where: { organizationId, isActive: true, channel: c } })));
  return channels.map((channel, i) => ({ channel, count: counts[i] })).filter(x => x.count > 0);
}

async function getAgentsByType(organizationId) {
  const types = ['CALL_CENTER', 'SALES', 'SUPPORT', 'BOOKING', 'MARKETING', 'CUSTOM'];
  const counts = await Promise.all(types.map(t => prisma.agent.count({ where: { organizationId, type: t, isActive: true } })));
  return types.map((type, i) => ({ type, count: counts[i] }));
}

async function getRecentActivity(organizationId) {
  return prisma.activityLog.findMany({
    where: { organizationId }, orderBy: { createdAt: 'desc' }, take: 20,
    include: { agent: { select: { id: true, name: true } } },
  });
}

module.exports = { getSummary, getTasksByStatus, getEventsByType, getAgentsByChannel, getAgentsByType, getRecentActivity };

// ─── Analytics for the dashboard charts ───────────────────────────────────────
// How agent replies were handled per day, review outcomes and speed, why replies
// were held, and per-agent performance, over the last `days` days.
const dayKey = (d) => new Date(d).toISOString().slice(0, 10);

function normaliseReason(r) {
  if (r.startsWith('AI flagged')) return 'AI judged it sensitive';
  if (r.startsWith('Agent is set')) return 'Agent reviews every reply';
  return r;
}

async function getAnalytics(organizationId, days = 14) {
  const span = Math.min(Math.max(parseInt(days, 10) || 14, 7), 90);
  const since = new Date();
  since.setUTCHours(0, 0, 0, 0);
  since.setUTCDate(since.getUTCDate() - (span - 1));

  const [messages, reviews, agents, conversations] = await Promise.all([
    prisma.message.findMany({
      where: { createdAt: { gte: since }, conversation: { organizationId } },
      select: { id: true, role: true, status: true, createdAt: true, conversation: { select: { agentId: true } } },
    }),
    prisma.reviewItem.findMany({
      where: { organizationId, createdAt: { gte: since } },
      select: { status: true, flagReason: true, createdAt: true, reviewedAt: true, originalOutput: true, editedOutput: true, messageId: true },
    }),
    prisma.agent.findMany({ where: { organizationId, isActive: true }, select: { id: true, name: true, channel: true, reviewRequired: true }, orderBy: { createdAt: 'asc' } }),
    prisma.conversation.findMany({ where: { organizationId, createdAt: { gte: since } }, select: { agentId: true, createdAt: true } }),
  ]);

  const reviewedMessageIds = new Set(reviews.filter((r) => r.messageId).map((r) => r.messageId));
  const categoryOf = (m) => {
    if (m.status === 'PENDING_REVIEW') return 'waiting';
    if (m.status === 'REJECTED') return 'rejected';
    return reviewedMessageIds.has(m.id) ? 'reviewed' : 'automatic';
  };

  // Daily series, one row per day even when empty.
  const daily = [];
  const byDay = {};
  for (let i = 0; i < span; i++) {
    const d = new Date(since);
    d.setUTCDate(since.getUTCDate() + i);
    const row = { date: dayKey(d), visitorMessages: 0, conversations: 0, automatic: 0, reviewed: 0, rejected: 0, waiting: 0 };
    daily.push(row);
    byDay[row.date] = row;
  }
  const totals = { replies: 0, automatic: 0, reviewed: 0, rejected: 0, waiting: 0, visitorMessages: 0 };
  const perAgent = Object.fromEntries(agents.map((a) => [a.id, { ...a, conversations: 0, replies: 0, automatic: 0, waiting: 0 }]));

  for (const m of messages) {
    const row = byDay[dayKey(m.createdAt)];
    if (m.role === 'CUSTOMER') { totals.visitorMessages++; if (row) row.visitorMessages++; continue; }
    if (m.role !== 'AGENT') continue;
    const cat = categoryOf(m);
    totals.replies++; totals[cat]++;
    if (row) row[cat]++;
    const a = perAgent[m.conversation.agentId];
    if (a) { a.replies++; if (cat === 'automatic') a.automatic++; if (cat === 'waiting') a.waiting++; }
  }
  for (const c of conversations) {
    const row = byDay[dayKey(c.createdAt)];
    if (row) row.conversations++;
    if (perAgent[c.agentId]) perAgent[c.agentId].conversations++;
  }

  // Review outcomes and speed.
  const outcomes = { approved: 0, edited: 0, rejected: 0, waiting: 0 };
  const minutes = [];
  const reasonCounts = {};
  for (const r of reviews) {
    if (r.status === 'PENDING') outcomes.waiting++;
    else if (r.status === 'REJECTED') outcomes.rejected++;
    else if (r.editedOutput && r.editedOutput !== r.originalOutput) outcomes.edited++;
    else outcomes.approved++;
    if (r.reviewedAt) minutes.push((new Date(r.reviewedAt) - new Date(r.createdAt)) / 60000);
    for (const reason of new Set((r.flagReason || '').split(' · ').filter(Boolean).map(normaliseReason))) {
      reasonCounts[reason] = (reasonCounts[reason] || 0) + 1;
    }
  }
  minutes.sort((a, b) => a - b);
  const median = minutes.length ? minutes[Math.floor((minutes.length - 1) / 2)] : null;
  const decided = totals.replies - totals.waiting;

  return {
    days: span,
    since: dayKey(since),
    daily,
    totals: {
      ...totals,
      conversations: conversations.length,
      automationRate: decided ? totals.automatic / decided : null,
    },
    reviews: {
      ...outcomes,
      total: reviews.length,
      medianMinutes: median === null ? null : Math.round(median * 10) / 10,
    },
    flagReasons: Object.entries(reasonCounts).map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count).slice(0, 6),
    agents: Object.values(perAgent).map((a) => ({
      ...a,
      automationRate: a.replies - a.waiting ? a.automatic / (a.replies - a.waiting) : null,
    })),
  };
}

module.exports.getAnalytics = getAnalytics;
