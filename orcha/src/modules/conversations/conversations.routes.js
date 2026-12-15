const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const ctrl = require('./conversations.controller');
const { authenticate } = require('../../middleware/auth');
const { resolveOrg } = require('../../middleware/authorize');

const limited = (windowMinutes, max) => rateLimit({
  windowMs: windowMinutes * 60 * 1000,
  max,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { message: 'Too many messages. Please wait a moment.', code: 'RATE_LIMITED' } },
});

// Visitor-facing: no login. Each conversation is protected by its own random
// visitor token (X-Visitor-Token header), and sending is rate limited per IP.
const publicRouter = Router();
publicRouter.get('/featured-agent', ctrl.featured);
publicRouter.get('/agents/:agentId', ctrl.getPublicAgent);
publicRouter.post('/agents/:agentId/conversations', limited(15, 10), ctrl.start);
publicRouter.get('/conversations/:id/messages', ctrl.publicMessages);
publicRouter.post('/conversations/:id/messages', limited(5, 20), ctrl.visitorSend);

// Team-facing inbox.
const teamRouter = Router();
teamRouter.use(authenticate, resolveOrg);
teamRouter.get('/', ctrl.list);
teamRouter.get('/:id', ctrl.getOne);
teamRouter.post('/:id/messages', ctrl.humanSend);
teamRouter.patch('/:id/status', ctrl.setStatus);

module.exports = { publicRouter, teamRouter };
