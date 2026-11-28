import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHash, buildHash } from '../public/js/urlstate.js';

test('parses routes', () => {
  assert.deepEqual(parseHash('').route, { view: 'dashboard' });
  assert.deepEqual(parseHash('#/').route, { view: 'dashboard' });
  assert.deepEqual(parseHash('#/lhr').route, { view: 'airport', code: 'LHR' });
  assert.deepEqual(parseHash('#/nope').route, { view: 'notfound' });
});

test('round-trips time and wind', () => {
  const state = { route: { view: 'airport', code: 'LCY' }, time: '2026-07-01T14:00', wind: { direction: 90, speed: 12 } };
  const hash = buildHash(state);
  assert.equal(hash, '#/lcy?t=2026-07-01T14:00&wind=090/12');
  assert.deepEqual(parseHash(hash), state);
});

test('rejects malformed parameters', () => {
  const p = parseHash('#/?t=garbage&wind=abc');
  assert.equal(p.time, null);
  assert.equal(p.wind, null);
});
