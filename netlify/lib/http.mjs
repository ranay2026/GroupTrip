// HTTP helpers shared by every function handler. Responses never include stack traces, SQL, upstream bodies or secrets.
import { LIMITS } from '../../public/js/lib/limits.js';

export class ApiError extends Error {
  /** @param {number} status @param {string} code @param {string} message @param {object} [extra] */
  constructor(status, code, message, extra = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export const badRequest = (message = 'Bad request.') => new ApiError(400, 'bad_request', message);
export const invalidInput = (field, message = 'That value is not valid.') => new ApiError(400, 'invalid_input', message, { field });
export const unauthorized = () => new ApiError(401, 'unauthorized', 'Please sign in.');
export const forbidden = (message = 'You do not have permission to do that.') => new ApiError(403, 'forbidden', message);
export const notFound = () => new ApiError(404, 'not_found', 'Not found.');
export const wrongState = (message = 'That is not possible right now.', code = 'wrong_state') => new ApiError(409, code, message);

export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }
  });
}

/** Builds the error envelope. `extra` keys (for example retryAfterSeconds, missingMemberIds) are added inside `error` and at top level. */
export function errorResponse(err) {
  if (!(err instanceof ApiError)) err = new ApiError(500, 'internal', 'Something went wrong. Please try again.');
  const { field, ...rest } = err.extra || {};
  const error = { code: err.code, message: err.message };
  if (field) error.field = field;
  Object.assign(error, rest);
  const headers = {};
  if (rest.retryAfterSeconds) headers['retry-after'] = String(rest.retryAfterSeconds);
  return json({ error, ...rest }, err.status, headers);
}

export function getBearer(req) {
  const h = req.headers.get('authorization') || '';
  const m = /^Bearer\s+([A-Za-z0-9._~+/=-]{10,4096})$/.exec(h.trim());
  return m ? m[1] : null;
}

export function requestId(deps) {
  return deps.randomBytes(6).toString('hex');
}

/** Reads a JSON object body with a hard byte limit (413 before parsing). */
export async function readJson(req, maxBytes = LIMITS.bodyBytes) {
  const declared = Number(req.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) throw new ApiError(413, 'too_large', 'That request is too large.');
  let text;
  try {
    text = await req.text();
  } catch {
    throw badRequest('Could not read the request.');
  }
  if (Buffer.byteLength(text, 'utf8') > maxBytes) throw new ApiError(413, 'too_large', 'That request is too large.');
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw badRequest('The request body must be JSON.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw badRequest('The request body must be a JSON object.');
  return body;
}

/**
 * Wraps a handler body: method check, error mapping, metadata-only logging.
 * `run(ctx)` returns a Response. `ctx.meta` may be set by run (action/task) before it returns or throws.
 */
export async function runHandler(deps, fn, req, context, { methods = ['POST'] } = {}, run) {
  const started = deps.now();
  const reqId = requestId(deps);
  const meta = {};
  let res;
  try {
    if (!methods.includes(req.method)) throw new ApiError(405, 'method_not_allowed', 'Method not allowed.');
    res = await run({ reqId, meta });
  } catch (err) {
    if (!(err instanceof ApiError)) {
      // Log the error class only. Messages from upstream clients can contain request data.
      deps.log.error({ reqId, fn, name: String(err && err.name), code: String(err && err.code) });
    }
    res = errorResponse(err);
  }
  deps.log.info({ reqId, fn, ...meta, status: res.status, ms: deps.now() - started });
  return res;
}
