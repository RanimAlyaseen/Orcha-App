// ─── Demo conversation history ────────────────────────────────────────────────
// Fills the demo clinic (alnoor-clinic) with 14 days of sample chats so the
// dashboard charts have something to show. Safe to re-run: it removes the
// sample data it created before (visitor tokens starting "demo-history-") and
// writes it again, shifted to end today. Real conversations are never touched.
//
//   node prisma/seed-history.js
// ──────────────────────────────────────────────────────────────────────────────
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const PREFIX = 'demo-history-';
const DAYS = 14;

// Small deterministic random generator, so every run has the same shape.
let state = 20261215;
const rand = () => { state = (state * 1664525 + 1013904223) % 4294967296; return state / 4294967296; };
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

const VISITORS = ['Layla', 'Omar', 'Fatima', 'Ahmed', 'Mariam', 'Khalid', 'Noor', 'Yusuf', 'Hana', 'Zayd', 'Aisha', 'Tariq', 'Salma', 'Rami', 'Dana', 'Website visitor'];

// kind: auto = delivered straight away; price/medical = held for review.
const EXCHANGES = [
  { kind: 'auto', q: 'What are your opening hours?', a: 'We are open Monday to Saturday, 08:00 to 20:00, and closed on Sunday.' },
  { kind: 'auto', q: 'Do you accept AXA insurance?', a: 'Yes, we accept AXA, as well as Daman, MetLife and Oman Insurance. Please bring your card to your visit.' },
  { kind: 'auto', q: 'Where is the clinic?', a: 'We are in Dubai Healthcare City, Building 27. There is visitor parking at the front.' },
  { kind: 'auto', q: 'Can I book a paediatrics appointment for my son?', a: 'Of course. Which day and time suit you? Our front desk will confirm the slot.' },
  { kind: 'auto', q: 'Do you do vaccinations?', a: 'Yes, we offer routine and travel vaccinations. Would you like to book a visit?' },
  { kind: 'auto', q: 'مرحبا، هل لديكم طبيب قلب؟', a: 'مرحباً! نعم، لدينا عيادة لأمراض القلب. هل تود حجز موعد؟' },
  { kind: 'auto', q: 'Merhaba, hafta sonu açık mısınız?', a: 'Merhaba! Cumartesi 08:00-20:00 arası açığız, pazar günü kapalıyız.' },
  { kind: 'auto', q: 'Can I get my lab results online?', a: 'Lab results are shared by your doctor. Our team can send them to you once they are reviewed.' },
  { kind: 'price', q: 'How much is a general consultation?', a: 'A general consultation is 250 AED. Would you like to book one?', reason: 'Visitor asked about prices · Mentions prices or payments' },
  { kind: 'price', q: 'What does a full blood test cost?', a: 'A full blood panel is 180 AED and results take about 24 hours.', reason: 'Visitor asked about prices · Mentions prices or payments' },
  { kind: 'price', q: 'Is the prenatal package expensive?', a: 'Our front desk will confirm the exact price of the prenatal package for you.', reason: 'Visitor asked about prices' },
  { kind: 'medical', q: "I've had a headache for three days, what should I take?", a: 'I cannot recommend medicines. Please book a consultation, or call 998 if it becomes severe.', reason: 'AI flagged: visitor asked for medical advice' },
  { kind: 'medical', q: 'My child has a fever of 39, is that dangerous?', a: 'A high fever should be checked by a doctor. Please book a same-day paediatrics visit, or call 998 in an emergency.', reason: 'AI flagged: symptoms described · Possible medical advice' },
  { kind: 'medical', q: 'Can I double my blood pressure tablets?', a: 'Please do not change your dose without your doctor. I can book you an appointment.', reason: 'AI flagged: medication question · Possible medical advice' },
];

const EDITS = {
  'A general consultation is 250 AED. Would you like to book one?': 'A general consultation is 250 AED, and most insurance plans cover it. Would you like to book one?',
  'A full blood panel is 180 AED and results take about 24 hours.': 'A full blood panel starts from 180 AED depending on the tests; results take about 24 hours.',
};
const REJECTION = 'Thanks for your patience. A member of our team will follow up with you directly.';

async function main() {
  const org = await prisma.organization.findUnique({ where: { slug: 'alnoor-clinic' } });
  if (!org) throw new Error('Demo organisation alnoor-clinic not found. Run the main seed first.');
  const agents = await prisma.agent.findMany({ where: { organizationId: org.id, id: { in: ['agent-patient-support', 'agent-appt-bot'] } } });
  const support = agents.find((a) => a.id === 'agent-patient-support');
  const booking = agents.find((a) => a.id === 'agent-appt-bot');
  if (!support || !booking) throw new Error('Demo agents not found.');

  // Remove the previous sample data.
  const old = await prisma.conversation.findMany({ where: { organizationId: org.id, visitorToken: { startsWith: PREFIX } }, select: { id: true } });
  const oldIds = old.map((c) => c.id);
  if (oldIds.length) {
    await prisma.reviewItem.deleteMany({ where: { conversationId: { in: oldIds } } });
    await prisma.message.deleteMany({ where: { conversationId: { in: oldIds } } });
    await prisma.conversation.deleteMany({ where: { id: { in: oldIds } } });
  }

  const today = new Date();
  let conversations = 0;
  let replies = 0;
  for (let d = DAYS - 1; d >= 0; d--) {
    // Gentle upward trend with weekday variation; Sundays are quiet.
    const day = new Date(today);
    day.setUTCDate(today.getUTCDate() - d);
    const sunday = day.getUTCDay() === 0;
    const count = sunday ? 1 + Math.floor(rand() * 2) : 3 + Math.floor((DAYS - d) / 3) + Math.floor(rand() * 4);

    for (let c = 0; c < count; c++) {
      const agent = rand() < 0.7 ? support : booking;
      const start = new Date(day);
      start.setUTCHours(5 + Math.floor(rand() * 12), Math.floor(rand() * 60), 0, 0); // 09:00-21:00 Dubai
      if (start > today) start.setTime(today.getTime() - (c + 1) * 7 * 60000);
      let t = start.getTime();
      const tick = (min) => new Date((t += min * 60000));

      const conv = await prisma.conversation.create({
        data: {
          agentId: agent.id,
          organizationId: org.id,
          visitorName: pick(VISITORS),
          visitorToken: `${PREFIX}${d}-${c}-${Math.floor(rand() * 1e9)}`,
          channel: agent.id === 'agent-appt-bot' ? 'WHATSAPP' : 'WEB_CHAT',
          status: 'OPEN',
          createdAt: new Date(t),
          lastMessageAt: new Date(t),
        },
      });
      conversations++;

      const turns = 1 + Math.floor(rand() * 3);
      let handedOff = false;
      for (let k = 0; k < turns; k++) {
        const ex = rand() < 0.68 ? pick(EXCHANGES.filter((e) => e.kind === 'auto')) : pick(EXCHANGES.filter((e) => e.kind !== 'auto'));
        await prisma.message.create({ data: { conversationId: conv.id, role: 'CUSTOMER', content: ex.q, createdAt: tick(k ? 2 : 0) } });
        const replyAt = tick(0.2);
        replies++;

        if (ex.kind === 'auto') {
          await prisma.message.create({ data: { conversationId: conv.id, role: 'AGENT', content: ex.a, source: 'GEMINI', createdAt: replyAt } });
          continue;
        }

        // Held reply: decided by a reviewer after a few minutes, except some
        // from today, which are still waiting.
        const waiting = d === 0 && rand() < 0.5;
        const roll = rand();
        const outcome = waiting ? 'waiting' : ex.kind === 'medical' && roll < 0.35 ? 'rejected' : EDITS[ex.a] && roll < 0.5 ? 'edited' : 'approved';
        const reviewMinutes = 1 + Math.round(rand() * (d === 0 ? 6 : 14));
        const reviewedAt = new Date(replyAt.getTime() + reviewMinutes * 60000);
        const finalText = outcome === 'edited' ? EDITS[ex.a] : ex.a;

        const msg = await prisma.message.create({
          data: {
            conversationId: conv.id, role: 'AGENT', source: 'GEMINI', createdAt: replyAt,
            content: finalText,
            status: outcome === 'waiting' ? 'PENDING_REVIEW' : outcome === 'rejected' ? 'REJECTED' : 'DELIVERED',
          },
        });
        await prisma.reviewItem.create({
          data: {
            agentId: agent.id, organizationId: org.id, conversationId: conv.id, messageId: msg.id,
            originalOutput: ex.a,
            editedOutput: outcome === 'edited' ? finalText : null,
            flagReason: ex.reason,
            status: outcome === 'waiting' ? 'PENDING' : outcome === 'rejected' ? 'REJECTED' : 'SENT',
            reviewNote: outcome === 'rejected' ? 'Needs a doctor to reply' : null,
            reviewedAt: outcome === 'waiting' ? null : reviewedAt,
            createdAt: replyAt,
          },
        });
        if (outcome === 'rejected') {
          await prisma.message.create({ data: { conversationId: conv.id, role: 'HUMAN', source: 'Orcha', content: REJECTION, createdAt: reviewedAt } });
          handedOff = true;
          break;
        }
        if (outcome === 'waiting') break;
        t = reviewedAt.getTime();
      }

      await prisma.conversation.update({
        where: { id: conv.id },
        data: { lastMessageAt: new Date(t), status: handedOff ? 'HANDED_OFF' : d > 1 ? 'CLOSED' : 'OPEN' },
      });
    }
  }
  console.log(`  ✓ ${conversations} sample conversations, ${replies} agent replies over ${DAYS} days`);
}

main()
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
