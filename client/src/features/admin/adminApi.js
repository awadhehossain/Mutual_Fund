import { apiDownload, apiGet, apiPatch, apiPost, apiPut } from '../../lib/apiClient';

export const getOverview = () => apiGet('/admin/overview').then((r) => r.data);
export const listUsers = (params, opts) => apiGet('/admin/users', params, opts);
export const setUserRoles = (id, body) => apiPut(`/admin/users/${id}/roles`, body).then((r) => r.data);
export const setUserStatus = (id, status) => apiPatch(`/admin/users/${id}/status`, { status }).then((r) => r.data);
export const unlockUser = (id) => apiPost(`/admin/users/${id}/unlock`).then((r) => r.data);
export const listAudit = (params, opts) => apiGet('/admin/audit-logs', params, opts);
export const exportAudit = (params) => apiDownload('/admin/audit-logs/export', params, 'fundbridge-audit-log.csv');
