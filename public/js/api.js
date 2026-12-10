// Fetch wrappers for /api/*. Adds Authorization: Bearer <access_token>. Never talks to Claude directly.
import { getAccessToken } from './auth.js';

export class ApiError extends Error {
  constructor({ status = 0, code = 'internal', message = '', field = null, retryAfterSeconds = null, extra = null }) {
    super(message || code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.field = field;
    this.retryAfterSeconds = retryAfterSeconds;
    this.extra = extra;
  }
}

export async function apiFetch(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { Accept: 'application/json' };
  if (auth) {
    const token = await getAccessToken();
    if (!token) throw new ApiError({ status: 401, code: 'unauthorized', message: 'Your session ended. Sign in again.' });
    headers.Authorization = `Bearer ${token}`;
  }
  const init = { method, headers };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(path, init);
  } catch {
    throw new ApiError({ status: 0, code: 'network', message: "Can't reach GroupTrip right now. Try again in a moment." });
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const e = (data && data.error) || {};
    if (res.status === 401) window.dispatchEvent(new CustomEvent('gt:unauthorized'));
    throw new ApiError({
      status: res.status,
      code: e.code || (res.status === 429 ? 'rate_limited' : 'internal'),
      message: e.message || '',
      field: e.field || null,
      retryAfterSeconds: e.retryAfterSeconds ?? data?.retryAfterSeconds ?? null,
      extra: data,
    });
  }
  return data;
}

const post = (path, payload) => apiFetch(path, { method: 'POST', body: payload });

export const tripAction = (action, params = {}) => post('/api/trip', { action, ...params });
export const agentTask = (task, params = {}) => post('/api/agent', { task, ...params });
export const weatherAction = (action, params = {}) => post('/api/weather', { action, ...params });

export function getFx(currencies = []) {
  const list = currencies.filter(Boolean).slice(0, 10);
  const qs = list.length ? `?currencies=${encodeURIComponent(list.join(','))}` : '';
  return apiFetch(`/api/fx${qs}`);
}

/** Public, capped demo chat. No Authorization header, no trip id (the server knows the demo trip). */
export const demoChat = (agentKey, message) => apiFetch('/api/demo-chat', { method: 'POST', body: { agentKey, message }, auth: false });
