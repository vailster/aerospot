import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseDirection, computeAirportOps, airportStatus, heathrowAlternation, isSpotActive, windComponents } from '../public/js/ops.js';
import { londonWallTimeToDate as at } from '../public/js/time.js';
import { SPOTS } from '../public/js/data.js';

const spot = id => SPOTS.find(s => s.id === id);
const wind = (direction, speed) => ({ direction, speed });

test('wind components', () => {
  const c = windComponents(270, 10, 270);
  assert.ok(Math.abs(c.headwind - 10) < 1e-9);
  assert.ok(Math.abs(windComponents(90, 10, 270).headwind + 10) < 1e-9);
});

test('Heathrow keeps westerly with up to 5 kt of tailwind', () => {
  assert.equal(chooseDirection('LHR', wind(90, 4)).direction, 'westerly');
  assert.equal(chooseDirection('LHR', wind(90, 5)).direction, 'westerly');
  assert.equal(chooseDirection('LHR', wind(90, 8)).direction, 'easterly');
  // 6 kt from 060 is a 5.2 kt tailwind on 27.
  assert.equal(chooseDirection('LHR', wind(60, 6)).direction, 'easterly');
  // Pure crosswind keeps the preference.
  assert.equal(chooseDirection('LHR', wind(180, 20)).direction, 'westerly');
  assert.equal(chooseDirection('LHR', wind(null, 3)).direction, 'westerly');
});

test('Other airports land into wind', () => {
  assert.equal(chooseDirection('LGW', wind(90, 3)).direction, 'easterly');
  assert.equal(chooseDirection('LCY', wind(100, 2)).direction, 'easterly');
  // Biggin Hill runway is 03/21: wind from 060 is a tailwind on 21.
  assert.equal(chooseDirection('BQH', wind(60, 10)).direction, 'easterly');
  // Wind from 120 is almost pure crosswind on 03/21, so 21 stays in use.
  assert.equal(chooseDirection('BQH', wind(120, 10)).direction, 'westerly');
  assert.equal(chooseDirection('BQH', wind(180, 10)).direction, 'westerly');
});

test('Heathrow easterly: arrivals 09L, departures 09R', () => {
  const ops = computeAirportOps('LHR', at('2026-07-01T10:00'), wind(90, 12));
  assert.deepEqual(ops.arrivals, ['09L']);
  assert.deepEqual(ops.departures, ['09R']);
  assert.ok(isSpotActive(spot('t5_mound'), ops));
  assert.ok(!isSpotActive(spot('myrtle_ave'), ops));
});

test('Heathrow alternation: weekly pattern, 15:00 switch, in London time', () => {
  let a = heathrowAlternation(at('2026-01-05T10:00'));
  assert.equal(a.amLanding, '27L');
  assert.equal(a.activeLanding, '27L');
  a = heathrowAlternation(at('2026-01-05T15:00'));
  assert.equal(a.period, 'pm');
  assert.equal(a.activeLanding, '27R');
  a = heathrowAlternation(at('2026-01-12T10:00'));
  assert.equal(a.amLanding, '27R');
  assert.equal(a.weekCommencing, '2026-01-12');
  // BST: 14:59 London is still the morning period.
  a = heathrowAlternation(at('2026-07-06T14:59'));
  assert.equal(a.period, 'am');
  assert.equal(a.amLanding, '27L');
  // Sunday evening belongs to the week that started the previous Monday.
  assert.equal(heathrowAlternation(at('2026-01-11T22:00')).weekCommencing, '2026-01-05');
  // Before 06:00 on Monday shows the coming week's pattern.
  a = heathrowAlternation(at('2026-01-12T05:00'));
  assert.equal(a.period, 'night');
  assert.equal(a.weekCommencing, '2026-01-12');
});

test('Heathrow night period has no movements; early arrivals only before 06:00', () => {
  const night = computeAirportOps('LHR', at('2026-01-07T02:00'), wind(240, 10));
  assert.equal(night.status.open, false);
  assert.deepEqual(night.arrivals, []);
  const early = computeAirportOps('LHR', at('2026-01-07T05:00'), wind(240, 10));
  assert.equal(early.status.phase, 'early');
  assert.equal(early.arrivals.length, 1);
  assert.deepEqual(early.departures, []);
});

test('London City hours', () => {
  assert.equal(airportStatus('LCY', at('2026-01-10T12:00')).open, true); // Sat
  assert.equal(airportStatus('LCY', at('2026-01-10T12:30')).open, false); // Sat
  assert.equal(airportStatus('LCY', at('2026-01-11T12:00')).open, false); // Sun
  assert.equal(airportStatus('LCY', at('2026-01-11T12:30')).open, true); // Sun
  assert.equal(airportStatus('LCY', at('2026-01-07T23:00')).open, false); // Wed night
  assert.equal(airportStatus('LCY', at('2026-01-07T06:30')).open, true);
  const ops = computeAirportOps('LCY', at('2026-01-10T15:00'), wind(240, 10));
  assert.deepEqual(ops.arrivals, []);
});

test('Gatwick reports standby runway in the same direction', () => {
  const ops = computeAirportOps('LGW', at('2026-01-07T12:00'), wind(240, 10));
  assert.deepEqual(ops.arrivals, ['26L']);
  assert.equal(ops.standby, '26R');
});

test('Spot matching uses explicit runway lists', () => {
  const west = computeAirportOps('BQH', at('2026-01-07T12:00'), wind(240, 10));
  const east = computeAirportOps('BQH', at('2026-01-07T12:00'), wind(40, 10));
  assert.ok(isSpotActive(spot('bqh_lookout'), west));
  assert.ok(isSpotActive(spot('bqh_lookout'), east));
  assert.ok(isSpotActive(spot('bqh_leaves_green'), west));
  assert.ok(!isSpotActive(spot('bqh_leaves_green'), east));
});

test('live traffic overrides the prediction when clear', async () => {
  const { applyObserved } = await import('../public/js/ops.js');
  const predicted = computeAirportOps('LHR', at('2026-11-28T16:00'), wind(160, 12));
  assert.equal(predicted.direction, 'westerly');
  const inf = { arrivals: { '09L': 3 }, departures: { '09R': 1 }, bestArrival: '09L', bestDeparture: '09R' };
  const seen = applyObserved('LHR', predicted, inf);
  assert.equal(seen.observed, true);
  assert.equal(seen.direction, 'easterly');
  assert.deepEqual(seen.arrivals, ['09L']);
  assert.deepEqual(seen.departures, ['09R']);
  assert.deepEqual(seen.predicted.arrivals, predicted.arrivals);
  assert.ok(isSpotActive(spot('t5_mound'), seen));
});

test('live traffic needs two arrivals, and confirms a matching prediction', async () => {
  const { applyObserved } = await import('../public/js/ops.js');
  const predicted = computeAirportOps('LGW', at('2026-11-28T16:00'), wind(170, 10));
  const one = applyObserved('LGW', predicted, { arrivals: { '08R': 1 }, departures: {}, bestArrival: '08R' });
  assert.equal(one.observed, undefined);
  assert.deepEqual(one.arrivals, ['26L']);
  const two = applyObserved('LGW', predicted, { arrivals: { '08R': 2 }, departures: {}, bestArrival: '08R' });
  assert.deepEqual(two.arrivals, ['08R']);
  assert.deepEqual(two.departures, ['08R']);
  assert.equal(two.standby, '08L');
  const same = applyObserved('LGW', predicted, { arrivals: { '26L': 4 }, departures: {}, bestArrival: '26L' });
  assert.equal(same.confirmed, true);
  assert.equal(same.observed, undefined);
});

test('closed airports ignore traffic', async () => {
  const { applyObserved } = await import('../public/js/ops.js');
  const closed = computeAirportOps('LCY', at('2026-01-10T15:00'), wind(240, 10));
  const r = applyObserved('LCY', closed, { arrivals: { '27': 3 }, departures: {}, bestArrival: '27' });
  assert.deepEqual(r.arrivals, []);
});
