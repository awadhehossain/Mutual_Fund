import { apiDelete, apiGet, apiPatch, apiPost, apiPostForm, apiPut } from '../../lib/apiClient';

const data = (p) => p.then((r) => r.data);
const full = (p) => p.then((r) => r); // keeps HTTP-level info the caller needs (data.status)

// Fund managers and administrators
export const listManageFunds = (params, opts) => data(apiGet('/manage/funds', params, opts));
export const listMySubmissions = (status, opts) => data(apiGet('/manage/nav-submissions', { status }, opts));
export const getFundForManage = (id, opts) => data(apiGet(`/funds/${id}`, undefined, opts));
export const createFund = (body) => data(apiPost('/funds', body));
export const updateFund = (id, body) => data(apiPut(`/funds/${id}`, body));
export const setFundStatus = (id, status) => data(apiPatch(`/funds/${id}/status`, { status }));
export const submitForReview = (id) => data(apiPost(`/funds/${id}/submit-review`));
export const fundSubmissions = (id, opts) => data(apiGet(`/funds/${id}/nav-submissions`, undefined, opts));
export const addNav = (id, rows, mode = 'insert') => full(apiPost(`/funds/${id}/nav?mode=${mode}`, rows)).then((r) => r.data);
export const deleteNav = (id, navId) => data(apiDelete(`/funds/${id}/nav/${navId}`));
export const importNavCsv = (id, file, mode = 'insert') => {
  const form = new FormData();
  form.append('file', file);
  return data(apiPostForm(`/funds/${id}/nav/import`, form, { mode }));
};
export const uploadDocument = (id, { file, title, docType, publishedDate, dataProvenance }) => {
  const form = new FormData();
  form.append('title', title);
  form.append('docType', docType);
  if (publishedDate) form.append('publishedDate', publishedDate);
  form.append('dataProvenance', dataProvenance);
  form.append('file', file);
  return data(apiPostForm(`/funds/${id}/documents`, form));
};
export const deleteDocument = (id, docId) => data(apiDelete(`/funds/${id}/documents/${docId}`));
export const addDividend = (id, body) => data(apiPost(`/funds/${id}/dividends`, body));
export const deleteDividend = (id, dividendId) => data(apiDelete(`/funds/${id}/dividends/${dividendId}`));

// Administrators: review queue
export const getReviewQueue = (opts) => data(apiGet('/admin/reviews', undefined, opts));
export const getReviewCounts = (opts) => data(apiGet('/admin/reviews/counts', undefined, opts));
export const approveNav = (ids, note) => data(apiPost('/admin/reviews/nav/approve', { ids, note }));
export const rejectNav = (ids, note) => data(apiPost('/admin/reviews/nav/reject', { ids, note }));
export const returnFund = (id, note) => data(apiPost(`/admin/reviews/funds/${id}/return`, { note }));
