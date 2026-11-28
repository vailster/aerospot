import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sunPosition, sunTimes, lightingFor } from '../public/js/sun.js';

const LONDON = [51.47, -0.45];
const minutesApart = (a, b) => Math.abs(a - b) / 60000;

test('midsummer sun times in London', () => {
  const t = sunTimes(new Date('2026-06-21T12:00:00Z'), ...LONDON);
  // Published values for Heathrow: sunrise ~03:43 UTC, sunset ~20:22 UTC.
  assert.ok(minutesApart(t.sunrise, new Date('2026-06-21T03:43:00Z')) < 4, t.sunrise.toISOString());
  assert.ok(minutesApart(t.sunset, new Date('2026-06-21T20:22:00Z')) < 4, t.sunset.toISOString());
  assert.ok(t.goldenMorningEnd > t.sunrise && t.goldenEveningStart < t.sunset);
});

test('sun position at solar noon is due south and ~62° high at midsummer', () => {
  const t = sunTimes(new Date('2026-06-21T12:00:00Z'), ...LONDON);
  const p = sunPosition(t.solarNoon, ...LONDON);
  assert.ok(Math.abs(p.azimuth - 180) < 1, String(p.azimuth));
  assert.ok(Math.abs(p.elevation - 62) < 1, String(p.elevation));
});

test('lighting classification', () => {
  assert.equal(lightingFor(90, { azimuth: 270, elevation: 30 }).key, 'front');
  assert.equal(lightingFor(90, { azimuth: 90, elevation: 30 }).key, 'back');
  assert.equal(lightingFor(90, { azimuth: 180, elevation: 30 }).key, 'side');
  assert.equal(lightingFor(90, { azimuth: 180, elevation: -10 }).key, 'dark');
  assert.ok(lightingFor(0, { azimuth: 180, elevation: 3 }).golden);
});
