import client from './client';

// Team inbox (requires login).
export const conversationApi = {
  list: (params = {}) => client.get('/conversations', { params }),
  getOne: (id) => client.get(`/conversations/${id}`),
  reply: (id, content) => client.post(`/conversations/${id}/messages`, { content }),
  setStatus: (id, status) => client.patch(`/conversations/${id}/status`, { status }),
};

// Visitor chat (no login). Uses fetch rather than the shared axios client so a
// 401 here never redirects the visitor to the team login page.
async function publicRequest(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(`/api/v1/public${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { 'X-Visitor-Token': token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(json?.error?.message || 'Something went wrong. Please try again.');
    error.status = res.status;
    throw error;
  }
  return json.data;
}

export const publicChatApi = {
  featuredAgent: () => publicRequest('/featured-agent'),
  agent: (agentId) => publicRequest(`/agents/${agentId}`),
  start: (agentId, visitorName) => publicRequest(`/agents/${agentId}/conversations`, { method: 'POST', body: { visitorName } }),
  messages: (conversationId, token) => publicRequest(`/conversations/${conversationId}/messages`, { token }),
  send: (conversationId, token, content) => publicRequest(`/conversations/${conversationId}/messages`, { method: 'POST', body: { content }, token }),
};
