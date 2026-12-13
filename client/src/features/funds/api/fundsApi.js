import { apiGet, apiUrl } from '../../../lib/apiClient';

// Each function returns { data, meta? } exactly as the API sends it.

export const getFunds = (params, opts) => apiGet('/funds', params, opts);
export const getFundFilters = (opts) => apiGet('/funds/filters', undefined, opts);
export const getFund = (id, opts) => apiGet(`/funds/${id}`, undefined, opts);
export const getNavHistory = (id, range, opts) => apiGet(`/funds/${id}/nav`, { range }, opts);
export const getPerformance = (id, opts) => apiGet(`/funds/${id}/performance`, undefined, opts);
export const getDocuments = (id, opts) => apiGet(`/funds/${id}/documents`, undefined, opts);
export const compareFunds = (ids, opts) => apiGet('/funds/compare', { ids: ids.join(',') }, opts);
export const documentDownloadUrl = (fundId, docId) => apiUrl(`/funds/${fundId}/documents/${docId}/download`);
