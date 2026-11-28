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

test('lighting timeline: facing north is front-lit all day, facing south never', async () => {
  const { lightingTimeline } = await import('../public/js/sun.js');
  const noon = new Date('2026-12-21T12:00:00Z');
  const north = lightingTimeline(LONDON, 0, noon);
  assert.equal(north.segments.length, 1);
  assert.equal(north.segments[0].key, 'front');
  assert.equal(north.best.length, 1);
  const south = lightingTimeline(LONDON, 180, noon);
  assert.equal(south.best.length, 0);
  assert.ok(south.segments.every(s => s.key !== 'front'));
});

test('lighting timeline: facing east is front-lit in the afternoon', async () => {
  const { lightingTimeline } = await import('../public/js/sun.js');
  const t = lightingTimeline(LONDON, 90, new Date('2026-06-21T12:00:00Z'));
  assert.equal(t.segments[0].key, 'back');
  assert.equal(t.segments.at(-1).key, 'front');
  assert.ok(t.best[0].start.getUTCHours() >= 12, t.best[0].start.toISOString());
  assert.equal(t.best.at(-1).end.getTime(), t.sunset.getTime());
  // Segments are contiguous from sunrise to sunset.
  for (let i = 1; i < t.segments.length; i++) assert.equal(t.segments[i].start.getTime(), t.segments[i - 1].end.getTime());
});
