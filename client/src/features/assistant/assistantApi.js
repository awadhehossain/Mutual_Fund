import { apiDelete, apiGet, apiPost } from '../../lib/apiClient';

const data = (p) => p.then((r) => r.data);

export const getStatus = (opts) => data(apiGet('/assistant/status', undefined, opts));
export const ask = (body) => data(apiPost('/assistant/chat', body));
export const listConversations = (opts) => data(apiGet('/assistant/conversations', undefined, opts));
export const getConversation = (id, opts) => data(apiGet(`/assistant/conversations/${id}`, undefined, opts));
export const deleteConversation = (id) => data(apiDelete(`/assistant/conversations/${id}`));

export const adminAiStatus = (opts) => data(apiGet('/admin/ai', undefined, opts));
export const syncDocuments = () => data(apiPost('/admin/ai/sync'));

/** Where an "Ask the assistant" link for a fund, campaign or the portfolio goes. */
export const askUrl = (scope) => {
  if (!scope) return '/assistant';
  if (scope.type === 'FUND') return `/assistant?fund=${scope.id}`;
  if (scope.type === 'CAMPAIGN') return `/assistant?campaign=${scope.id}`;
  if (scope.type === 'PORTFOLIO') return '/assistant?portfolio=1';
  return '/assistant';
};

export const SCOPE_LABEL = { GENERAL: 'General', FUND: 'Fund', CAMPAIGN: 'Campaign', PORTFOLIO: 'Your portfolio' };
