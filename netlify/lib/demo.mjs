// Demo chat helpers: visitor hashing, canned replies, caps. Nothing about a message is stored.
import { createHash } from 'node:crypto';
import { DEMO_TRIP_ID } from '../../public/js/lib/constants.js';

export { DEMO_TRIP_ID };
export const DEFAULT_PER_VISITOR = 5;
export const DEFAULT_GLOBAL = 200;
export const DEMO_AGENT_KEYS = ['facilitator', 'researcher', 'weather_scout', 'budget_keeper', 'logistics', 'devils_advocate'];

/** sha256(salt + ':' + todayUTC + ':' + ip) as hex. The raw IP is never stored or logged. */
export function visitorHash(salt, todayUTC, ip) {
  return createHash('sha256').update(`${salt}:${todayUTC}:${ip}`).digest('hex');
}

/** Strict non-negative integer from env text; anything else (missing, empty, NaN, negative, decimal) uses the default. */
export function intFromEnv(value, fallback) {
  const t = typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '';
  if (!/^\d{1,6}$/.test(t)) return fallback;
  return Number(t);
}

/** The salt must be at least 32 characters, otherwise demo chat fails closed (canned replies only). */
export const saltOk = (salt) => typeof salt === 'string' && salt.length >= 32;

const CANNED = {
  facilitator: 'This is a sample reply from the Facilitator. In a real trip I compare what each traveler needs, show who gave way, and recommend one option. Humans decide. Sign up to chat freely.',
  researcher: 'This is a sample reply from the Researcher. I order the decisions by how fast they sell out, such as lodging first, then flights. These are typical booking windows, not guarantees. Sign up to chat freely.',
  weather_scout: 'This is a sample reply from the Weather Scout. I describe what is typical for your dates, based on the last ten years. It is never a forecast. Sign up to chat freely.',
  budget_keeper: 'This is a sample reply from the Budget Keeper. I convert prices to US dollars with the latest Frankfurter reference rate and always show both amounts. Sign up to chat freely.',
  logistics: 'This is a sample reply from Logistics. I look for tight connections, long transfers and awkward check-in times, and suggest simple fixes. Sign up to chat freely.',
  devils_advocate: 'This is a sample reply from the Devil\u2019s Advocate. I ask what could go wrong with a big decision and raise risks and questions. I never veto; only travelers decide. Sign up to chat freely.',
  advocate: 'This is a sample reply from a traveler’s advocate. In a real trip I argue for one traveler’s needs, and their private limits stay private. Sign up to chat freely.'
};

export function cannedReply(agentKey) {
  return CANNED[agentKey && agentKey.startsWith('advocate:') ? 'advocate' : agentKey] || CANNED.facilitator;
}
