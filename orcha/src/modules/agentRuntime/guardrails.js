// ─── Guardrails ───────────────────────────────────────────────────────────────
// Deterministic checks that hold a draft reply for human review, independent of
// what the model says about itself. Each rule has a readable reason that is
// shown to the reviewer in the Review Queue.
// ──────────────────────────────────────────────────────────────────────────────

const RULES = [
  { reason: 'Mentions prices or payments', pattern: /(\$|€|£|₺|\bprice|\bcost|\bfee|\bpay(ment)?\b|\brefund|\bdiscount|\binvoice|\bfiyat|\bücret|سعر|تكلفة)/i },
  { reason: 'Possible medical advice', pattern: /\b(diagnos|prescri|dosage|dose\b|mg\b|medication|symptom|treatment|ilaç|teşhis|دواء|تشخيص)/i },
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
function decide({ agentRequiresReview, modelNeedsReview, modelReason, reply }) {
  const reasons = [];
  if (agentRequiresReview) reasons.push('Agent is set to review every reply');
  if (modelNeedsReview) reasons.push(modelReason ? `AI flagged: ${modelReason}` : 'AI flagged this reply');
  reasons.push(...checkReply(reply));
  const unique = [...new Set(reasons)];
  return { hold: unique.length > 0, reason: unique.length ? unique.join(' · ') : null };
}

module.exports = { checkReply, decide };
