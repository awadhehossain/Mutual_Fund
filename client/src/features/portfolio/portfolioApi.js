import { apiDownload, apiGet, apiPost } from '../../lib/apiClient';

const data = (p) => p.then((r) => r.data);

/** A new UUID for each attempt: the server needs one in the Idempotency-Key header. */
export const newRequestKey = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });

// investor
export const simulateInvestment = (body, key) => data(apiPost('/investment-requests/simulate', body, { headers: { 'Idempotency-Key': key } }));
export const simulateWithdrawal = (body, key) => data(apiPost('/withdrawal-requests/simulate', body, { headers: { 'Idempotency-Key': key } }));
export const cancelRequest = (kind, id) => data(apiPost(`/${kind === 'INVESTMENT' ? 'investment' : 'withdrawal'}-requests/${id}/cancel`));
export const getPortfolio = (opts) => data(apiGet('/portfolio', undefined, opts));
export const getHistory = (opts) => data(apiGet('/portfolio/history', undefined, opts));
export const getMyRequests = (opts) => data(apiGet('/portfolio/requests', undefined, opts));
export const getRequestLimits = (opts) => data(apiGet('/portfolio/limits', undefined, opts));
export const downloadReport = (format) => apiDownload('/portfolio/report', { format }, `fundbridge-portfolio.${format}`);

// administrator
export const adminRequests = (params, opts) => apiGet('/admin/requests', params, opts);
export const approveRequest = (kind, id, note) => data(apiPost(`/admin/requests/${kind.toLowerCase()}/${id}/approve`, { note }));
export const rejectRequest = (kind, id, note) => data(apiPost(`/admin/requests/${kind.toLowerCase()}/${id}/reject`, { note }));
