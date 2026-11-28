import { test } from 'node:test';
import assert from 'node:assert/strict';
import { londonParts, londonWallTimeToDate, dateToLondonInput, daysBetweenYmd, addDaysYmd } from '../public/js/time.js';

test('London wall time converts correctly in winter and summer', () => {
  assert.equal(londonWallTimeToDate('2026-01-15T14:00').toISOString(), '2026-01-15T14:00:00.000Z');
  assert.equal(londonWallTimeToDate('2026-07-01T14:00').toISOString(), '2026-07-01T13:00:00.000Z');
});

test('londonParts follows DST regardless of host timezone', () => {
  // Clocks went forward at 01:00 UTC on 29 March 2026.
  const p = londonParts(new Date('2026-03-29T01:30:00Z'));
  assert.equal(p.hour, 2);
  assert.equal(p.minute, 30);
  assert.equal(p.weekday, 0);
  assert.equal(londonParts(new Date('2026-03-29T00:30:00Z')).hour, 0);
});

test('round trip through the datetime-local format', () => {
  for (const v of ['2026-01-05T06:00', '2026-07-04T12:30', '2026-10-25T23:59']) {
    assert.equal(dateToLondonInput(londonWallTimeToDate(v)), v);
  }
});

test('calendar helpers', () => {
  assert.equal(daysBetweenYmd('2026-01-05', '2026-01-12'), 7);
  assert.equal(daysBetweenYmd('2026-01-05', '2026-01-04'), -1);
  assert.equal(addDaysYmd('2026-03-28', 2), '2026-03-30');
});
