import { apiDelete, apiGet, apiPost, apiPostForm, apiPut } from '../../lib/apiClient';

const data = (p) => p.then((r) => r.data);

// public
export const listCampaigns = (params, opts) => apiGet('/campaigns', params, opts);
export const getCampaign = (id, opts) => data(apiGet(`/campaigns/${id}`, undefined, opts));
export const getCategories = (opts) => data(apiGet('/campaigns/categories', undefined, opts));
export const getLimits = (opts) => data(apiGet('/campaigns/limits', undefined, opts));

// investor
/** key: an Idempotency-Key made once per attempt, so a double click or a retry records one contribution. */
export const contribute = (id, amountBdt, key) => data(apiPost(`/campaigns/${id}/contributions`, { amountBdt }, { headers: { 'Idempotency-Key': key } }));
export const myContributions = (opts) => data(apiGet('/contributions/mine', undefined, opts));

// organizer
export const myCampaigns = (opts) => data(apiGet('/campaigns/mine', undefined, opts));
export const getOrganizerProfile = (opts) => data(apiGet('/organizer/profile', undefined, opts));
export const saveOrganizerProfile = (body) => data(apiPut('/organizer/profile', body));
export const createCampaign = (body) => data(apiPost('/campaigns', body));
export const updateCampaign = (id, body) => data(apiPut(`/campaigns/${id}`, body));
export const uploadCampaignDocument = (id, { file, title, docType }) => {
  const form = new FormData();
  form.append('title', title);
  form.append('docType', docType);
  form.append('file', file);
  return data(apiPostForm(`/campaigns/${id}/documents`, form));
};
export const deleteCampaignDocument = (id, docId) => data(apiDelete(`/campaigns/${id}/documents/${docId}`));
export const postCampaignUpdate = (id, body) => data(apiPost(`/campaigns/${id}/updates`, body));
export const markFinalMilestone = (id, note) => data(apiPost(`/campaigns/${id}/final-milestone`, { note }));

// owner or administrator: every status change goes through one endpoint
export const moveCampaign = (id, to, comment) => data(apiPost(`/campaigns/${id}/transition`, { to, comment }));

// administrator
export const adminCampaigns = (params, opts) => apiGet('/admin/campaigns', params, opts);
export const runSchedule = () => data(apiPost('/admin/campaigns/run-schedule'));
export const getCrowdfundingSettings = (opts) => data(apiGet('/admin/settings/crowdfunding', undefined, opts));
export const saveCrowdfundingSettings = (body) => data(apiPut('/admin/settings/crowdfunding', body));

export const newIdempotencyKey = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
