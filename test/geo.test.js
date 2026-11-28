import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toLocalKm } from '../public/js/geo.js';

test('local projection gives distances in km', () => {
  const p = toLocalKm([51.47 + 1 / 110.57, -0.45], [51.47, -0.45]);
  assert.ok(Math.abs(p.y - 1) < 1e-9 && Math.abs(p.x) < 1e-9);
  // Heathrow to Gatwick is about 38 km.
  const g = toLocalKm([51.1481, -0.1903], [51.4700, -0.4543]);
  assert.ok(Math.abs(Math.hypot(g.x, g.y) - 40) < 3, String(Math.hypot(g.x, g.y)));
});
