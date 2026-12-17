/**
 * The only caller of the AI service. Shared service token, a timeout on every call, and a small
 * circuit breaker: after 3 failures in a row, calls fail fast for 30 seconds instead of waiting.
 * Every failure becomes 503 AI_UNAVAILABLE; nothing else in FundBridge depends on this module.
 */
const env = require('../../config/env');
const AppError = require('../../utils/AppError');

const FAILURES_TO_OPEN = 3;
const OPEN_MS = 30_000;
const state = { failures: 0, openUntil: 0 };

function unavailable(why) {
  const e = new AppError(503, 'AI_UNAVAILABLE', 'The assistant is temporarily unavailable. Everything else on FundBridge works as usual.');
  e.reason = why; // for the server log only
  return e;
}

function noteFailure() {
  state.failures += 1;
  if (state.failures >= FAILURES_TO_OPEN) state.openUntil = Date.now() + OPEN_MS;
}

/** method, path ('/v1/answer'), and either json or form (FormData). Returns the parsed body. */
async function call(method, path, { json, form, timeoutMs = env.ai.timeoutMs } = {}) {
  if (!env.ai.enabled) throw unavailable('disabled');
  if (Date.now() < state.openUntil) throw unavailable('circuit open');
  const headers = { 'X-Service-Token': env.ai.token, Accept: 'application/json' };
  let body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form) body = form;
  let res;
  try {
    res = await fetch(`${env.ai.url}${path}`, { method, headers, body, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    noteFailure();
    throw unavailable(err.name === 'TimeoutError' ? 'timeout' : 'unreachable');
  }
  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }
  if (res.status >= 500 || res.status === 401) {
    // 401 means the two services don't share the same token: a setup problem, not the user's.
    noteFailure();
    throw unavailable(res.status === 401 ? 'token mismatch' : `status ${res.status}`);
  }
  state.failures = 0;
  state.openUntil = 0;
  if (!res.ok) {
    const e = payload && payload.error ? payload.error : { code: 'AI_REQUEST_FAILED', message: 'The AI service refused the request.' };
    throw new AppError(res.status === 422 ? 422 : 400, e.code || 'AI_REQUEST_FAILED', e.message || 'The AI service refused the request.');
  }
  return payload;
}

/** Health without raising: { available, ... }. Short timeout so pages never wait on it. */
async function health() {
  if (!env.ai.enabled) return { available: false, reason: 'disabled' };
  if (Date.now() < state.openUntil) return { available: false, reason: 'recent failures' };
  try {
    const res = await fetch(`${env.ai.url}/health`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return { available: false, reason: `status ${res.status}` };
    return { available: true, ...(await res.json()) };
  } catch {
    return { available: false, reason: 'unreachable' };
  }
}

const breakerState = () => ({ failures: state.failures, open: Date.now() < state.openUntil });
const resetBreaker = () => {
  state.failures = 0;
  state.openUntil = 0;
};

module.exports = { call, health, breakerState, resetBreaker };
