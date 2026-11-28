import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inferRunwayUse, normaliseReadsb, aircraftNear } from '../public/js/traffic.js';

// Offset a [lat, lon] by km east/north.
const offset = ([lat, lon], eastKm, northKm) => [lat + northKm / 110.57, lon + eastKm / (111.32 * Math.cos(lat * Math.PI / 180))];
const ac = (id, [lat, lon], track, altFt, vertRateFpm = null) => ({ id, lat, lon, track, altFt, vertRateFpm, onGround: false });

test('Heathrow arrivals on 27L and departures on 27R are told apart', () => {
  const t27L = [51.4648, -0.4340];
  const t09L = [51.4775, -0.4850];
  const list = [
    ac('a1', offset(t27L, 5, 0), 270, 1600, -700),
    ac('a2', offset(t27L, 10, 0.1), 268, 3000, -700),
    ac('d1', offset(t09L, -3, 0), 270, 2500, 2000),
    ac('x1', offset(t27L, 5, 0), 90, 1600), // wrong direction
    { ...ac('g1', t27L, 270, 0), onGround: true },
  ];
  const r = inferRunwayUse('LHR', list);
  assert.equal(r.bestArrival, '27L');
  assert.equal(r.arrivals['27L'], 2);
  assert.equal(r.bestDeparture, '27R');
  assert.equal(r.arrivals['27R'], undefined);
});

test('Easterly arrivals on 09L at Heathrow', () => {
  const t09L = [51.4775, -0.4850];
  const r = inferRunwayUse('LHR', [ac('a', offset(t09L, -6, 0), 90, 2000, -600)]);
  assert.equal(r.bestArrival, '09L');
});

test('normaliser', () => {
  const a = normaliseReadsb({ hex: 'abc', flight: 'BAW12 ', lat: 51, lon: 0, alt_baro: 'ground', track: 90 });
  assert.equal(a.callsign, 'BAW12');
  assert.equal(a.onGround, true);
  assert.equal(normaliseReadsb({ hex: 'x', lat: 51, lon: 0, alt_baro: 3000 }).altFt, 3000);
});

test('aircraftNear filters by distance from the airport', () => {
  const list = [{ lat: 51.47, lon: -0.45 }, { lat: 51.15, lon: -0.19 }, { lat: 52.5, lon: -1.9 }];
  assert.equal(aircraftNear('LHR', list).length, 2); // Heathrow itself and Gatwick (~38 km)
  assert.equal(aircraftNear('LHR', list, 10).length, 1);
});
