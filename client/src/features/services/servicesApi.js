import { apiDelete, apiDownload, apiGet, apiPost, apiPostForm, apiPut } from '../../lib/apiClient';

const data = (p) => p.then((r) => r.data);

// notifications
export const getNotifications = (params, opts) => apiGet('/notifications', params, opts);
export const getUnreadCount = (opts) => data(apiGet('/notifications/unread-count', undefined, opts));
export const markRead = (id) => data(apiPost(`/notifications/${id}/read`));
export const markAllRead = () => data(apiPost('/notifications/read-all'));

// complaints
export const fileComplaint = (body) => data(apiPost('/complaints', body));
export const myComplaints = (opts) => data(apiGet('/complaints/mine', undefined, opts));
export const getComplaint = (id, opts) => data(apiGet(`/complaints/${id}`, undefined, opts));
export const commentComplaint = (id, text) => data(apiPost(`/complaints/${id}/comments`, { text }));
export const withdrawComplaint = (id) => data(apiPost(`/complaints/${id}/withdraw`));
export const reopenComplaint = (id, text) => data(apiPost(`/complaints/${id}/reopen`, { text }));
export const attachEvidence = (id, file) => {
  const form = new FormData();
  form.append('file', file);
  return data(apiPostForm(`/complaints/${id}/attachments`, form));
};
export const downloadEvidence = (a) => apiDownload(a.downloadUrl.replace(/^\/api/, ''), undefined, a.originalFileName);
export const adminComplaints = (params, opts) => apiGet('/admin/complaints', params, opts);
export const complaintAssignees = (opts) => data(apiGet('/admin/complaints/assignees', undefined, opts));
export const assignComplaint = (id, assigneeId) => data(apiPost(`/admin/complaints/${id}/assign`, assigneeId ? { assigneeId } : {}));
export const resolveComplaint = (id, text) => data(apiPost(`/admin/complaints/${id}/resolve`, { text }));

// experts and consultations
export const listExperts = (opts) => data(apiGet('/experts', undefined, opts));
export const getExpert = (id, opts) => data(apiGet(`/experts/${id}`, undefined, opts));
export const getMyExpertProfile = (opts) => data(apiGet('/expert/profile', undefined, opts));
export const saveMyExpertProfile = (body) => data(apiPut('/expert/profile', body));
export const getMySlots = (opts) => data(apiGet('/expert/slots', undefined, opts));
export const addSlots = (body) => data(apiPost('/expert/slots', body));
export const withdrawSlot = (id) => data(apiDelete(`/expert/slots/${id}`));
export const bookConsultation = (body) => data(apiPost('/consultations', body));
export const myConsultations = (opts) => data(apiGet('/consultations/mine', undefined, opts));
export const getConsultation = (id, opts) => data(apiGet(`/consultations/${id}`, undefined, opts));
export const moveConsultation = (id, action, body = {}) => data(apiPost(`/consultations/${id}/${action}`, body));
export const getMessages = (id, after = 0, opts) => data(apiGet(`/consultations/${id}/messages`, { after }, opts));
export const sendMessage = (id, text) => data(apiPost(`/consultations/${id}/messages`, { text }));

// Times on screen are Bangladesh time (UTC+6 all year).
const DHAKA = 'Asia/Dhaka';
export const formatSlot = (iso, opts = {}) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: DHAKA, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, ...opts }).format(new Date(iso));
export const formatTime = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: DHAKA, hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso));
export const dayKey = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: DHAKA }).format(new Date(iso));
export const formatDay = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: DHAKA, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso));
/** "2026-12-20" + "15:30" typed by a person in Bangladesh -> ISO with the +06:00 offset. */
export const bdLocalToIso = (date, time) => `${date}T${time}:00+06:00`;
