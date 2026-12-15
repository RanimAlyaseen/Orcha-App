// ─── Scripted replies (backup) ────────────────────────────────────────────────
// Used when no Gemini key is configured or the API call fails, so the demo never
// breaks. Replies are simple keyword matches, clearly not real AI.
// ──────────────────────────────────────────────────────────────────────────────

const REPLIES = [
  { match: /\b(hi|hello|hey|merhaba|selam|مرحبا|السلام)\b/i,
    reply: (a, org) => `Hello! I'm ${a.name} from ${org}. How can I help you today?` },
  { match: /\b(book|appointment|schedule|reserve|randevu|موعد)/i,
    reply: () => 'I can help you book an appointment. Which day and time work best for you?' },
  { match: /\b(price|cost|fee|how much|fiyat|ücret|سعر)/i,
    reply: () => 'Fees depend on the doctor and your insurance cover. A member of our team will confirm the exact price for you.' },
  { match: /\b(insurance|insurer|sigorta|تأمين)/i,
    reply: (a) => fact(a, /Accepted insurance:\s*([^.]+)/i, (v) => `We accept ${v}. Please bring your insurance card to your visit.`)
      || 'A member of our team will confirm whether your insurance is accepted.' },
  { match: /\b(hour|open|close|when|saat|متى)/i,
    reply: (a) => fact(a, /Open\s+([^.]+)/i, (v) => `We are open ${v}.`)
      || 'A member of our team will confirm our opening hours for you.' },
  { match: /\b(thank|thanks|teşekkür|شكرا)/i,
    reply: () => 'You are welcome! Is there anything else I can help with?' },
];

// Pull a fact (hours, insurers) from the agent's own instructions, so the backup
// replies never contradict what the team wrote.
function fact(agent, pattern, format) {
  const m = (agent.instructions || '').match(pattern);
  return m ? format(m[1].trim()) : null;
}

function scriptedReply(agent, organizationName, customerMessage) {
  const hit = REPLIES.find((r) => r.match.test(customerMessage || ''));
  if (hit) return hit.reply(agent, organizationName);
  return `Thanks for your message. I've noted it and a member of the ${organizationName} team can follow up if needed. Is there anything else I can help with?`;
}

module.exports = { scriptedReply };
