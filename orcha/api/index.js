// ─── Vercel entry point ───────────────────────────────────────────────────────
// On Vercel the API runs as a serverless function instead of a long-running
// server, so we export the Express app (app.js) rather than calling listen().
// Requests reach this function through the frontend's rewrites, so trust the
// first proxy hop for client IPs (used by rate limiting).
// ──────────────────────────────────────────────────────────────────────────────

const app = require('../src/app');

app.set('trust proxy', 1);

module.exports = app;
