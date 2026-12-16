// ─── Guardrails ───────────────────────────────────────────────────────────────
// Deterministic checks that hold a draft reply for human review, independent of
// what the model says about itself. Each rule has a readable reason that is
// shown to the reviewer in the Review Queue.
// ──────────────────────────────────────────────────────────────────────────────

const RULES = [
  // Hold replies that state an amount or deal with money, not ones that only
  // say the team will confirm the price.
  { reason: 'Mentions prices or payments', pattern: /([$€£₺]\s?\d|\d[\d.,]*\s?(aed|usd|eur|tl|dirhams?|lira|درهم)\b|\brefund|\bdiscount|\binvoice|\bpayment plan)/i },
  // Hold replies that suggest a condition, medicine or dose; a reply that only
  // declines to diagnose and suggests booking is fine.
  { reason: 'Possible medical advice', pattern: /(\bprescri|\bdosage|\bdose\b|\d+\s?mg\b|\bmedication|\byou should take\b|\bmight be (a|an)\b|\bsounds like (a|an)\b|\bilaç|دواء)/i },
  { reason: 'Promise or guarantee', pattern: /\b(guarantee|promise|definitely will|100%|garanti)/i },
  { reason: 'Shares personal or contact data', pattern: /\b(password|credit card|iban|passport|ssn|tc kimlik)\b/i },
];

/** Returns the reasons a reply must be reviewed (empty array = safe to send). */
function checkReply(text) {
  return RULES.filter((r) => r.pattern.test(text || '')).map((r) => r.reason);
}

/**
 * Combines every source of "hold this for review" into one decision.
 * @returns {{hold: boolean, reason: string|null}}
 */
// Questions whose answers a person should always check, whatever the reply says.
const QUESTION_RULES = [
  { reason: 'Visitor asked about prices', pattern: /(\bprice|\bcost|\bfee|\bhow much|\bcharge|\bfiyat|\bücret|\bne kadar|سعر|تكلفة|كم)/i },
];

function decide({ agentRequiresReview, modelNeedsReview, modelReason, reply, question = '' }) {
  const reasons = [];
  if (agentRequiresReview) reasons.push('Agent is set to review every reply');
  reasons.push(...QUESTION_RULES.filter((r) => r.pattern.test(question)).map((r) => r.reason));
  if (modelNeedsReview) reasons.push(modelReason ? `AI flagged: ${modelReason}` : 'AI flagged this reply');
  reasons.push(...checkReply(reply));
  const unique = [...new Set(reasons)];
  return { hold: unique.length > 0, reason: unique.length ? unique.join(' · ') : null };
}

module.exports = { checkReply, decide };
