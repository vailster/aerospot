// Runway diagram: an at-a-glance picture of which way aircraft are moving and why.
// Drawn from real coordinates (north up). Pure string output so it can be tested.

import { AIRPORTS, SPOTS } from './data.js';
import { isSpotActive, cardinal } from './ops.js';
import { toLocalKm } from './traffic.js';

const W = 400;
const PAD = 22;
const HEADER = 40;
const DEG = Math.PI / 180;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f = n => n.toFixed(1);

/** Spots for an airport, in display order (their 1-based number is index + 1). */
export function airportSpots(code) {
  return SPOTS.filter(s => s.airport === code);
}

function runwayLengthKm(rw) {
  const [a, b] = Object.values(rw.ends).map(e => e.threshold);
  const p = toLocalKm(b, a);
  return Math.hypot(p.x, p.y);
}

/** Length (km) of drawn approach / climb-out paths, scaled to the runway. */
function pathLengths(rw) {
  const approach = Math.min(3, Math.max(1.4, 0.85 * runwayLengthKm(rw)));
  return { approach, departure: approach * 0.8 };
}

/**
 * Layout: projects coordinates into the SVG and sizes the drawing to the airport.
 * Bounds include every possible approach/climb-out path, so the picture doesn't
 * jump around when the runway direction changes.
 */
export function layout(code) {
  const ap = AIRPORTS[code];
  const origin = ap.position;
  const pts = [];
  for (const rw of ap.runways) {
    const { approach, departure } = pathLengths(rw);
    for (const end of Object.values(rw.ends)) {
      const t = toLocalKm(end.threshold, origin);
      const ux = Math.sin(end.heading * DEG), uy = Math.cos(end.heading * DEG);
      pts.push(t, { x: t.x - ux * approach, y: t.y - uy * approach }, { x: t.x + ux * (departure + runwayLengthKm(rw)), y: t.y + uy * (departure + runwayLengthKm(rw)) });
    }
  }
  airportSpots(code).forEach(s => pts.push(toLocalKm(s.position, origin)));

  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const dx = Math.max(maxX - minX, 0.5), dy = Math.max(maxY - minY, 0.5);
  const innerW = W - 2 * PAD;
  const drawH = Math.min(240, Math.max(130, innerW * (dy / dx)));
  const scale = Math.min(innerW / dx, drawH / dy);
  const H = HEADER + drawH + 2 * PAD;
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const midY = HEADER + PAD + drawH / 2;
  const project = ll => {
    const p = toLocalKm(ll, origin);
    return [W / 2 + (p.x - cx) * scale, midY - (p.y - cy) * scale];
  };
  return { W, H, scale, project, centre: project(origin) };
}

// SVG direction of travel for a heading (y grows downward).
const unit = h => [Math.sin(h * DEG), -Math.cos(h * DEG)];

// Text rotation along a direction, kept upright.
function uprightAngle([ux, uy]) {
  let a = Math.atan2(uy, ux) / DEG;
  if (a > 90) a -= 180;
  if (a < -90) a += 180;
  return a;
}

// Plane glyph pointing along +x, centred on the origin.
const PLANE = 'M 8 0 L 2 -1.6 L -1 -7 L -3 -7 L -1 -1.6 L -5.5 -1.4 L -7 -3.5 L -8.5 -3.5 L -7.5 0 L -8.5 3.5 L -7 3.5 L -5.5 1.4 L -1 1.6 L -3 7 L -1 7 L 2 1.6 Z';

function movingPlane(d, cls, animate, [sx, sy], angle) {
  if (animate) {
    return `<g class="diagram-plane ${cls}"><path d="${PLANE}"/><animateMotion dur="5s" repeatCount="indefinite" rotate="auto" path="${d}"/></g>`;
  }
  return `<g class="diagram-plane ${cls}" transform="translate(${f(sx)} ${f(sy)}) rotate(${f(angle)})"><path d="${PLANE}"/></g>`;
}

function windBadge(wind) {
  const calm = wind.direction == null || !(wind.speed > 0);
  const text = calm
    ? (wind.speed > 0 ? `Wind variable ${Math.round(wind.speed)} kt` : 'Wind calm')
    : `Wind ${String(Math.round(wind.direction)).padStart(3, '0')}° ${Math.round(wind.speed)} kt`;
  const sub = calm ? 'no strong preference' : `blowing from the ${cardinal(wind.direction)}`;
  // The arrow shows where the wind is blowing TO.
  const arrow = calm ? '' : `<g transform="translate(20 20) rotate(${f(wind.direction + 180)})">
      <path d="M 0 -9 L 5 -1 L 1.6 -1 L 1.6 9 L -1.6 9 L -1.6 -1 L -5 -1 Z" class="diagram-wind-arrow"/>
    </g>`;
  return `<g class="diagram-wind" transform="translate(${PAD - 8} 4)">
      <circle cx="20" cy="20" r="15" class="diagram-wind-ring"/>
      ${arrow}
      <text x="42" y="17" class="diagram-head">${esc(text)}</text>
      <text x="42" y="30" class="diagram-sub">${esc(sub)}</text>
    </g>`;
}

/**
 * Build the diagram SVG.
 * @param ops   result of computeAirportOps
 * @param opts  { animate: boolean, preview: string|null (caption when showing a non-current time) }
 */
export function diagramSvg(code, ops, { animate = true, preview = null } = {}) {
  const ap = AIRPORTS[code];
  const L = layout(code);
  const { project } = L;
  const id = `dg-${code.toLowerCase()}`;

  let runways = '', endLabels = '', paths = '', pathLabels = '', planes = '';

  for (const rw of ap.runways) {
    const ids = Object.keys(rw.ends);
    const pts = ids.map(k => project(rw.ends[k].threshold));
    const [a, b] = pts;
    const arr = ids.some(k => ops.arrivals.includes(k));
    const dep = ids.some(k => ops.departures.includes(k));
    const state = rw.standby ? 'standby' : arr && dep ? 'mixed' : arr ? 'arrival' : dep ? 'departure' : 'idle';
    const line = `x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}"`;
    runways += `<line ${line} class="dg-runway ${state}"/>`;
    if (state === 'mixed') runways += `<line ${line} class="dg-runway mixed-overlay"/>`;
    if (rw.standby) continue;

    // Outward normal: away from the airport centre (or "up" for a single runway).
    const [ux0, uy0] = unit(rw.ends[ids[0]].heading);
    let nx = -uy0, ny = ux0;
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const others = ap.runways.filter(r => r !== rw && !r.standby);
    const away = others.length
      ? (mid[0] - L.centre[0]) * nx + (mid[1] - L.centre[1]) * ny
      : -ny; // single runway: put labels on the upper side
    if (away < 0) { nx = -nx; ny = -ny; }

    const { approach, departure } = pathLengths(rw);
    ids.forEach((k, i) => {
      const end = rw.ends[k];
      const [ux, uy] = unit(end.heading);
      const th = pts[i];
      const far = pts[1 - i];
      const isArr = ops.arrivals.includes(k);
      const isDep = ops.departures.includes(k);
      const endCls = isArr ? 'arrival' : isDep ? 'departure' : 'idle';
      // End labels go on the inner side; path labels on the outer side, so they never meet.
      endLabels += `<text x="${f(th[0] + ux * 8 - nx * 13)}" y="${f(th[1] + uy * 8 - ny * 13 + 3)}" text-anchor="middle" class="dg-end ${endCls}">${k}</text>`;

      const angle = uprightAngle([ux, uy]);
      if (isArr) {
        const len = approach * L.scale;
        const s = [th[0] - ux * len, th[1] - uy * len];
        const e = [th[0] - ux * 4, th[1] - uy * 4];
        const d = `M ${f(s[0])} ${f(s[1])} L ${f(e[0])} ${f(e[1])}`;
        paths += `<path d="${d}" class="dg-path arrival" marker-end="url(#${id}-arr)"/>`;
        const lp = [th[0] - ux * len * 0.55 + nx * 15, th[1] - uy * len * 0.55 + ny * 15];
        pathLabels += `<text transform="translate(${f(lp[0])} ${f(lp[1] + 3)}) rotate(${f(angle)})" text-anchor="middle" class="dg-path-label arrival">LANDING ${k}</text>`;
        planes += movingPlane(d, 'arrival', animate, [th[0] - ux * len * 0.4, th[1] - uy * len * 0.4], Math.atan2(uy, ux) / DEG);
      }
      if (isDep) {
        const len = departure * L.scale;
        const s = [far[0] + ux * 4, far[1] + uy * 4];
        const e = [far[0] + ux * len, far[1] + uy * len];
        const d = `M ${f(s[0])} ${f(s[1])} L ${f(e[0])} ${f(e[1])}`;
        paths += `<path d="${d}" class="dg-path departure" marker-end="url(#${id}-dep)"/>`;
        const lp = [far[0] + ux * len * 0.5 + nx * 15, far[1] + uy * len * 0.5 + ny * 15];
        pathLabels += `<text transform="translate(${f(lp[0])} ${f(lp[1] + 3)}) rotate(${f(angle)})" text-anchor="middle" class="dg-path-label departure">DEPARTING ${k}</text>`;
        planes += movingPlane(d, 'departure', animate, [far[0] + ux * len * 0.5, far[1] + uy * len * 0.5], Math.atan2(uy, ux) / DEG);
      }
    });
  }

  let pins = '';
  airportSpots(code).forEach((s, i) => {
    const [x, y] = project(s.position);
    const active = isSpotActive(s, ops);
    const [vx, vy] = unit(s.viewBearing);
    const r = 24, half = 28 * DEG;
    const rot = (ang, [px, py]) => [px * Math.cos(ang) - py * Math.sin(ang), px * Math.sin(ang) + py * Math.cos(ang)];
    const p1 = rot(-half, [vx * r, vy * r]);
    const p2 = rot(half, [vx * r, vy * r]);
    const wedge = `M ${f(x)} ${f(y)} L ${f(x + p1[0])} ${f(y + p1[1])} A ${r} ${r} 0 0 1 ${f(x + p2[0])} ${f(y + p2[1])} Z`;
    pins += `
      <g class="dg-spot ${active ? 'active' : 'inactive'}" data-spot="${s.id}" role="button" tabindex="0"
         aria-label="${i + 1}: ${esc(s.name)}${active ? ', good now' : ''}, facing ${cardinal(s.viewBearing)}">
        <path d="${wedge}" class="dg-spot-view"/>
        <circle cx="${f(x)}" cy="${f(y)}" r="8" class="dg-spot-pin"/>
        <text x="${f(x)}" y="${f(y + 3.2)}" text-anchor="middle" class="dg-spot-num">${i + 1}</text>
      </g>`;
  });

  let status = '';
  if (!ops.status.open) status = `<text x="${W - PAD - 26}" y="${HEADER / 2 + 4}" text-anchor="end" class="dg-closed">CLOSED NOW</text>`;
  else if (preview) status = `<text x="${W - PAD - 26}" y="${HEADER / 2 + 4}" text-anchor="end" class="dg-preview">${esc(preview)}</text>`;

  const describe = !ops.status.open
    ? `${ap.name} is closed. `
    : `Aircraft landing on ${ops.arrivals.join(', ') || 'no runway'} and departing from ${ops.departures.join(', ') || 'no runway'}. `;

  return `
    <svg viewBox="0 0 ${W} ${f(L.H)}" width="100%" xmlns="http://www.w3.org/2000/svg" role="group"
         aria-label="Runway diagram for ${esc(ap.name)}. ${esc(describe)}">
      <defs>
        <marker id="${id}-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" class="dg-head arrival"/></marker>
        <marker id="${id}-dep" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" class="dg-head departure"/></marker>
      </defs>
      <rect x="0" y="0" width="${W}" height="${f(L.H)}" class="svg-bg"/>
      <line x1="0" y1="${HEADER}" x2="${W}" y2="${HEADER}" class="dg-divider"/>
      ${windBadge(ops.wind)}
      ${status}
      <g transform="translate(${W - PAD} ${HEADER / 2})" class="dg-north" aria-hidden="true">
        <path d="M 0 -9 L 4 3 L 0 0 L -4 3 Z"/>
        <text y="14" text-anchor="middle">N</text>
      </g>
      <g aria-hidden="true">${paths}${runways}${planes}${endLabels}${pathLabels}</g>
      ${pins}
    </svg>`;
}
