// Fetch wrapper that understands the team envelope:
//   success: { success: true, data, meta? }
//   error:   { success: false, error: { code, message, fields?, traceId? } }
//
// Signed-in requests carry "Authorization: Bearer <access token>". When the API answers 401,
// the client asks /auth/refresh for a new token once (the refresh cookie is httpOnly, so
// page scripts never see it) and repeats the request.

const BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(status, code, message, fields, traceId) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.traceId = traceId;
  }

  /** { fieldName: 'message' } for showing errors under form fields. */
  fieldMap() {
    return Object.fromEntries((this.fields || []).map((f) => [f.field, f.message]));
  }
}

let accessToken = null;
let refreshHandler = null;

export const setAccessToken = (token) => {
  accessToken = token;
};
export const getAccessToken = () => accessToken;
/** The auth provider registers a function that refreshes the session and returns the new token (or null). */
export const setRefreshHandler = (fn) => {
  refreshHandler = fn;
};

/** Builds "?a=1&b=x&b=y", skipping empty values. Arrays become repeated keys. */
export function buildQuery(params = {}) {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) value.forEach((v) => sp.append(key, String(v)));
    else sp.append(key, String(value));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export const apiUrl = (path) => `${BASE}${path}`;

async function rawFetch(method, path, { params, body, signal, accept = 'application/json', headers: extra = {} }) {
  const headers = { ...extra, Accept: accept };
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json'; // the browser sets the multipart boundary itself
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  try {
    return await fetch(`${BASE}${path}${buildQuery(params)}`, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      signal,
      credentials: 'include',
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the FundBridge API. Check that the server is running on port 5000.');
  }
}

async function toError(res) {
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  const e = body && body.error;
  return new ApiError(res.status, e?.code || 'HTTP_ERROR', e?.message || `The request failed (HTTP ${res.status}).`, e?.fields, e?.traceId);
}

/** Sends a request; on a 401 with a token, refreshes once and repeats. Returns the Response. */
async function send(method, path, opts = {}) {
  let res = await rawFetch(method, path, opts);
  const isAuthCall = path.startsWith('/auth/');
  if (res.status === 401 && accessToken && refreshHandler && !isAuthCall) {
    await refreshHandler(); // sets a new token, or clears it when the session has ended
    res = await rawFetch(method, path, opts);
  }
  return res;
}

async function request(method, path, opts) {
  const res = await send(method, path, opts);
  let body = null;
  if (res.ok) {
    try {
      body = await res.json();
    } catch {
      body = null;
    }
  }
  if (!res.ok || !body || body.success === false) throw res.ok ? new ApiError(res.status, 'BAD_RESPONSE', 'The server sent an unexpected answer.') : await toError(res);
  return body;
}

export const apiGet = (path, params, { signal } = {}) => request('GET', path, { params, signal });
export const apiPost = (path, body, opts = {}) => request('POST', path, { ...opts, body: body ?? {} });
export const apiPut = (path, body, opts = {}) => request('PUT', path, { ...opts, body });
export const apiPatch = (path, body, opts = {}) => request('PATCH', path, { ...opts, body });
export const apiDelete = (path, opts = {}) => request('DELETE', path, opts);
/** Sends a FormData body (file uploads). */
export const apiPostForm = (path, formData, params) => request('POST', path, { body: formData, params });

/** Downloads a file from an endpoint that needs sign-in (a plain link can't send the token). */
export async function apiDownload(path, params, fallbackName) {
  const res = await send('GET', path, { params, accept: '*/*' });
  if (!res.ok) throw await toError(res);
  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const name = (disposition.match(/filename="?([^";]+)"?/) || [])[1] || fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
