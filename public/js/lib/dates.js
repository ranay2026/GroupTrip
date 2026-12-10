// Pure date helpers. No DOM, no globals except Intl and Date.
// Date-only values ("YYYY-MM-DD") are always formatted in UTC so they never shift a day.

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(value) {
  if (typeof value !== 'string') return false;
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

/** Today's UTC calendar date as YYYY-MM-DD. `now` is a Date (injectable for tests). */
export function todayUTC(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

/** Add whole days to an ISO date and return an ISO date. */
export function addDays(iso, days) {
  if (!isIsoDate(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Whole days from a to b (b - a). Both ISO dates. */
export function daysBetween(a, b) {
  if (!isIsoDate(a) || !isIsoDate(b)) return null;
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86400000);
}

/** A deadline date D has "passed" when today > D (contract section 0). */
export function hasPassed(deadlineIso, today) {
  if (!isIsoDate(deadlineIso) || !isIsoDate(today)) return false;
  return today > deadlineIso;
}

/** "10 Dec 2026" style long date for a date-only value. Falls back to the raw string. */
export function formatDate(iso, locale, options = { dateStyle: 'medium' }) {
  if (!isIsoDate(iso)) return typeof iso === 'string' ? iso : '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** Date plus time for a timestamp string, in the viewer's time zone. */
export function formatDateTime(ts, locale) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(d);
}

/** Time of day only ("10:42") in the viewer's time zone. */
export function formatTime(ts, locale) {
  const d = ts instanceof Date ? ts : new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(d);
}

/** Month name for 1..12. */
export function monthName(n, locale, style = 'long') {
  if (!Number.isInteger(n) || n < 1 || n > 12) return '';
  return new Intl.DateTimeFormat(locale, { month: style, timeZone: 'UTC' }).format(new Date(Date.UTC(2021, n - 1, 1)));
}

/** "June to August" (wraps the new year when end < start). */
export function formatMonthWindow(startMonth, endMonth, locale) {
  const a = monthName(startMonth, locale);
  const b = monthName(endMonth, locale);
  if (!a || !b) return '';
  return startMonth === endMonth ? a : `${a} to ${b}`;
}

/** True when the month of an ISO date lies inside the (possibly wrapping) month window. */
export function monthInWindow(month, startMonth, endMonth) {
  if (startMonth <= endMonth) return month >= startMonth && month <= endMonth;
  return month >= startMonth || month <= endMonth;
}

/**
 * True when any day from start..end falls outside the month window.
 * Used to show the "dates are outside the window" warning before saving (AC-DB-6).
 */
export function datesOutsideWindow(startIso, endIso, window) {
  if (!isIsoDate(startIso) || !isIsoDate(endIso) || !window) return false;
  const { startMonth, endMonth } = window;
  if (!startMonth || !endMonth) return false;
  const total = daysBetween(startIso, endIso);
  if (total === null || total < 0) return false;
  for (let i = 0; i <= total; i += 1) {
    const month = Number(addDays(startIso, i).slice(5, 7));
    if (!monthInWindow(month, startMonth, endMonth)) return true;
  }
  return false;
}

/** Hours (rounded up) left until an ISO timestamp, or 0 when it has passed. */
export function hoursLeft(untilTs, now = new Date()) {
  const t = new Date(untilTs).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.ceil((t - now.getTime()) / 3600000));
}
