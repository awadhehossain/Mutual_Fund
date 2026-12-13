import { apiGet, apiPatch, apiPost } from '../../lib/apiClient';

// Each returns the envelope's data.
export const register = (body) => apiPost('/auth/register', body).then((r) => r.data);
export const login = (body) => apiPost('/auth/login', body).then((r) => r.data);
export const refresh = () => apiPost('/auth/refresh').then((r) => r.data);
export const logout = () => apiPost('/auth/logout').then((r) => r.data);
export const forgotPassword = (body) => apiPost('/auth/forgot-password', body).then((r) => r.data);
export const resetPassword = (body) => apiPost('/auth/reset-password', body).then((r) => r.data);
export const changePassword = (body) => apiPost('/auth/change-password', body).then((r) => r.data);
export const getMe = () => apiGet('/users/me').then((r) => r.data);
export const updateMe = (body) => apiPatch('/users/me', body).then((r) => r.data);
