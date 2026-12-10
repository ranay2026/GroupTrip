import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isIsoDate, todayUTC, addDays, daysBetween, hasPassed, formatDate, monthName,
  formatMonthWindow, monthInWindow, datesOutsideWindow, hoursLeft,
} from '../../public/js/lib/dates.js';

test('isIsoDate accepts real dates only', () => {
  assert.equal(isIsoDate('2027-02-28'), true);
  assert.equal(isIsoDate('2027-02-30'), false);
  assert.equal(isIsoDate('2027-2-3'), false);
  assert.equal(isIsoDate(null), false);
});

test('todayUTC uses the UTC calendar date', () => {
  assert.equal(todayUTC(new Date('2026-12-10T23:59:59Z')), '2026-12-10');
  assert.equal(todayUTC(new Date('2026-12-11T00:00:01Z')), '2026-12-11');
});

test('addDays and daysBetween cross month and year ends', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(daysBetween('2026-12-30', '2027-01-02'), 3);
  assert.equal(daysBetween('bad', '2027-01-02'), null);
});

test('a deadline has passed only after its date (today > D)', () => {
  assert.equal(hasPassed('2027-02-01', '2027-02-01'), false);
  assert.equal(hasPassed('2027-02-01', '2027-02-02'), true);
  assert.equal(hasPassed(null, '2027-02-02'), false);
});

test('formatDate never shifts a day for date-only values', () => {
  assert.equal(formatDate('2026-12-09', 'en-US', { dateStyle: 'long' }), 'December 9, 2026');
  assert.equal(formatDate('2026-12-09', 'en-GB', { dateStyle: 'long' }), '9 December 2026');
  assert.equal(formatDate('nonsense', 'en-US'), 'nonsense');
});

test('month names and windows, including a window that wraps the new year', () => {
  assert.equal(monthName(6, 'en-US'), 'June');
  assert.equal(monthName(13, 'en-US'), '');
  assert.equal(formatMonthWindow(6, 8, 'en-US'), 'June to August');
  assert.equal(formatMonthWindow(6, 6, 'en-US'), 'June');
  assert.equal(monthInWindow(1, 11, 2), true);
  assert.equal(monthInWindow(6, 11, 2), false);
});

test('datesOutsideWindow warns when any day leaves the window (AC-DB-6)', () => {
  const win = { startMonth: 6, endMonth: 8 };
  assert.equal(datesOutsideWindow('2027-06-10', '2027-06-20', win), false);
  assert.equal(datesOutsideWindow('2027-08-28', '2027-09-03', win), true);
  assert.equal(datesOutsideWindow('2027-12-28', '2028-01-03', { startMonth: 11, endMonth: 2 }), false);
  assert.equal(datesOutsideWindow('2027-06-10', '2027-06-20', null), false);
});

test('hoursLeft rounds up and never goes negative', () => {
  const now = new Date('2026-12-10T00:00:00Z');
  assert.equal(hoursLeft('2026-12-10T01:30:00Z', now), 2);
  assert.equal(hoursLeft('2026-12-09T00:00:00Z', now), 0);
});
