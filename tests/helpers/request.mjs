// Request helpers for handler tests.
//   makeRequest({ method, path, token, body, rawBody, headers })  builds a web Request (JSON body by default)
//   call(handler, req, context)                                   runs a handler, returns { status, body, headers }
//   post(handler, path, token, body, context)                     shorthand for a JSON POST
import { Buffer } from 'node:buffer';

export function makeRequest({ method = 'POST', path = '/api/x', token = null, body, rawBody, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.authorization = `Bearer ${token}`;
  let payload;
  if (rawBody !== undefined) payload = rawBody;
  else if (body !== undefined) { payload = JSON.stringify(body); h['content-type'] = 'application/json'; }
  if (payload !== undefined) h['content-length'] = String(Buffer.byteLength(payload));
  return new Request(`https://grouptrip.example.test${path}`, { method, headers: h, body: method === 'GET' || method === 'HEAD' ? undefined : payload });
}

export async function call(handler, req, context = {}) {
  const res = await handler(req, context);
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: res.status, body, text, headers: res.headers };
}

export const post = (handler, path, token, body, context) => call(handler, makeRequest({ path, token, body }), context);
export const get = (handler, path, token, context) => call(handler, makeRequest({ method: 'GET', path, token }), context);
