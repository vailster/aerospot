import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagramSvg, layout, airportSpots } from '../public/js/diagram.js';
import { computeAirportOps } from '../public/js/ops.js';
import { londonWallTimeToDate as at } from '../public/js/time.js';
import { AIRPORT_ORDER } from '../public/js/data.js';

const ops = (code, t, direction, speed) => computeAirportOps(code, at(t), { direction, speed });
const count = (s, re) => (s.match(re) || []).length;

test('labels the runways in use with direction of travel', () => {
  const west = diagramSvg('LHR', ops('LHR', '2026-01-05T10:00', 250, 12), { animate: false });
  assert.match(west, /LANDING 27L/);
  assert.match(west, /DEPARTING 27R/);
  const east = diagramSvg('LHR', ops('LHR', '2026-01-05T10:00', 70, 12), { animate: false });
  assert.match(east, /LANDING 09L/);
  assert.match(east, /DEPARTING 09R/);
  assert.equal(count(east, /marker-end=/g), 2);
});

test('shows the wind, and a calm wind without an arrow', () => {
  assert.match(diagramSvg('LGW', ops('LGW', '2026-01-05T10:00', 250, 12)), /Wind 250° 12 kt/);
  const calm = diagramSvg('LGW', ops('LGW', '2026-01-05T10:00', null, 0));
  assert.match(calm, /Wind calm/);
  assert.doesNotMatch(calm, /diagram-wind-arrow/);
});

test('closed airports show no flight paths', () => {
  const svg = diagramSvg('LCY', ops('LCY', '2026-01-10T15:00', 250, 12));
  assert.match(svg, /CLOSED NOW/);
  assert.doesNotMatch(svg, /LANDING|DEPARTING|marker-end=/);
});

test('one numbered, focusable pin per spot, outside the aria-hidden group', () => {
  for (const code of AIRPORT_ORDER) {
    const svg = diagramSvg(code, ops(code, '2026-01-07T12:00', 250, 10));
    const n = airportSpots(code).length;
    assert.equal(count(svg, /class="dg-spot /g), n, code);
    assert.equal(count(svg, /tabindex="0"/g), n, code);
    const hidden = svg.slice(svg.indexOf('<g aria-hidden="true">'), svg.indexOf('</g>\n      \n      <g class="dg-spot'));
    assert.doesNotMatch(hidden, /tabindex/);
  }
});

test('animation can be turned off for reduced motion', () => {
  const o = ops('LHR', '2026-01-05T10:00', 250, 12);
  assert.match(diagramSvg('LHR', o, { animate: true }), /animateMotion/);
  assert.doesNotMatch(diagramSvg('LHR', o, { animate: false }), /animateMotion/);
});

test('layout keeps every airport inside the drawing', () => {
  for (const code of AIRPORT_ORDER) {
    const L = layout(code);
    assert.ok(L.H >= 200 && L.H <= 340, `${code} height ${L.H}`);
    for (const s of airportSpots(code)) {
      const [x, y] = L.project(s.position);
      assert.ok(x > 0 && x < L.W && y > 40 && y < L.H, `${code} ${s.id} at ${x},${y}`);
    }
  }
});
