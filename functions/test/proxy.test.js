import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { handleApi, trimAircraft, clearCache, TTL } from '../proxy.js';

const json = (body, status = 200) => async () => ({ ok: status < 400, status, json: async () => body });
beforeEach(clearCache);

test('trims aircraft to the fields the site uses and drops ones without a position', () => {
  const out = trimAircraft([{ hex: 'a', lat: 51, lon: 0, alt_baro: 1000, mach: 0.7 }, { hex: 'b' }]);
  assert.deepEqual(out, [{ hex: 'a', lat: 51, lon: 0, alt_baro: 1000 }]);
});

test('traffic comes from adsb.fi and is CDN-cacheable', async () => {
  const r = await handleApi('/api/traffic', { fetchImpl: json({ aircraft: [{ hex: 'a', lat: 51, lon: 0 }] }) });
  assert.equal(r.status, 200);
  assert.equal(r.body.source, 'adsb.fi');
  assert.equal(r.body.aircraft.length, 1);
  assert.match(r.headers['Cache-Control'], new RegExp(`s-maxage=${TTL.traffic}`));
});

test('falls back to adsb.lol when adsb.fi fails', async () => {
  const fetchImpl = async url => url.includes('adsb.fi')
    ? { ok: false, status: 503, json: async () => ({}) }
    : { ok: true, status: 200, json: async () => ({ ac: [{ hex: 'b', lat: 51, lon: 0 }] }) };
  const r = await handleApi('/api/traffic', { fetchImpl });
  assert.equal(r.body.source, 'adsb.lol');
});

test('reports a short-lived 502 when every source fails', async () => {
  const r = await handleApi('/api/traffic', { fetchImpl: json({}, 500) });
  assert.equal(r.status, 502);
  assert.match(r.headers['Cache-Control'], /s-maxage=5/);
});

test('caches upstream responses in memory', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; return { ok: true, status: 200, json: async () => ([{ icaoId: 'EGLL' }]) }; };
  await handleApi('/api/metar', { fetchImpl, now: 0 });
  await handleApi('/api/metar', { fetchImpl, now: 1000 });
  assert.equal(calls, 1);
  await handleApi('/api/metar', { fetchImpl, now: (TTL.metar + 1) * 1000 });
  assert.equal(calls, 2);
});

test('unknown routes are 404, so it is not an open proxy', async () => {
  const r = await handleApi('/api/https://example.com');
  assert.equal(r.status, 404);
});
