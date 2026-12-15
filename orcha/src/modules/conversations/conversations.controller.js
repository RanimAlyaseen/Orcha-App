const svc = require('./conversations.service');
const { sendSuccess } = require('../../utils/response');

const wrap = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };
const visitorToken = (req) => req.headers['x-visitor-token'];

// Public (visitor) endpoints
const getPublicAgent = wrap(async (req, res) => sendSuccess(res, await svc.getPublicAgent(req.params.agentId)));
const featured = wrap(async (req, res) => sendSuccess(res, await svc.getFeaturedAgent()));
const start = wrap(async (req, res) => sendSuccess(res, await svc.startConversation(req.params.agentId, req.body?.visitorName), 201));
const publicMessages = wrap(async (req, res) => sendSuccess(res, await svc.listPublicMessages(req.params.id, visitorToken(req))));
const visitorSend = wrap(async (req, res) => sendSuccess(res, await svc.sendVisitorMessage(req.params.id, visitorToken(req), req.body?.content), 201));

// Team endpoints
const list = wrap(async (req, res) => sendSuccess(res, await svc.listConversations(req.organizationId, req.query)));
const getOne = wrap(async (req, res) => sendSuccess(res, await svc.getConversation(req.params.id, req.organizationId)));
const humanSend = wrap(async (req, res) => sendSuccess(res, await svc.sendHumanMessage(req.params.id, req.organizationId, req.user, req.body?.content), 201));
const setStatus = wrap(async (req, res) => sendSuccess(res, await svc.setStatus(req.params.id, req.organizationId, req.user, req.body?.status)));

module.exports = { getPublicAgent, featured, start, publicMessages, visitorSend, list, getOne, humanSend, setStatus };
