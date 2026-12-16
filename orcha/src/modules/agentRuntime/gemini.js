// ─── Gemini client ────────────────────────────────────────────────────────────
// Calls Google's Gemini API to draft an agent reply. The model returns JSON with
// the reply text and its own judgement of whether a human should check it first.
// Uses fetch (built into Node 18+), so no SDK dependency is needed.
// ──────────────────────────────────────────────────────────────────────────────

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const TIMEOUT_MS = 20_000;

const isConfigured = () => Boolean(process.env.GEMINI_API_KEY);
const modelName = () => process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

function buildSystemPrompt(agent, organizationName) {
  return [
    `You are "${agent.name}", an AI assistant working for ${organizationName}.`,
    agent.description ? `Your role: ${agent.description}` : null,
    agent.instructions ? `Instructions from your team:\n${agent.instructions}` : null,
    `Reply in ${agent.language || 'English'} unless the customer clearly writes in another language; then match their language.`,
    'Keep replies short and friendly (at most 4 sentences). Never invent prices, medical diagnoses, legal advice, refunds or promises you cannot verify.',
    'Set needs_review to true when the reply states a price or amount, discusses payments or refunds, gives medical or legal advice (such as what a symptom might mean or what medicine or dose to take), handles personal data or a complaint, or when you are unsure. Do not set it when you only decline, say the team will confirm something, or suggest booking a consultation. Give a short reason.',
  ].filter(Boolean).join('\n\n');
}

/**
 * @param {object} agent           Agent record (name, description, instructions, language)
 * @param {string} organizationName
 * @param {{role: 'CUSTOMER'|'AGENT'|'HUMAN', content: string}[]} history  oldest first, ends with the customer's message
 * @returns {Promise<{reply: string, needsReview: boolean, reason: string|null}>}
 */
async function generateReply(agent, organizationName, history) {
  const contents = history.map((m) => ({
    role: m.role === 'CUSTOMER' ? 'user' : 'model',
    parts: [{ text: m.content }],
  }));

  const body = {
    systemInstruction: { parts: [{ text: buildSystemPrompt(agent, organizationName) }] },
    contents,
    generationConfig: {
      temperature: 0.6,
      maxOutputTokens: 600,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          reply: { type: 'STRING' },
          needs_review: { type: 'BOOLEAN' },
          reason: { type: 'STRING' },
        },
        required: ['reply', 'needs_review'],
      },
      // Flash models "think" by default; replies here are short, so skip it for speed.
      // Older 2.5 models accept a thinking budget; newer ones manage it themselves.
      ...(modelName().startsWith('gemini-2.5') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    },
  };

  const res = await fetch(`${API_BASE}/${modelName()}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Gemini API ${res.status}: ${detail.slice(0, 200)}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  const parsed = JSON.parse(text);
  const reply = String(parsed.reply || '').trim();
  if (!reply) throw new Error('Gemini returned an empty reply.');

  return {
    reply,
    needsReview: Boolean(parsed.needs_review),
    reason: parsed.reason ? String(parsed.reason).trim() : null,
  };
}

module.exports = { isConfigured, modelName, generateReply, buildSystemPrompt };
