// AeroSpot UI: state, rendering and event wiring.
// All operational decisions come from ops.js; this file only displays them.

import { AIRPORTS, AIRPORT_ORDER, SPOTS } from './data.js';
import { computeAirportOps, isSpotActive, cardinal, norm360 } from './ops.js';
import {
  londonParts, londonWallTimeToDate, dateToLondonInput, formatLondonClock, formatLondonDate,
} from './time.js';
import { sunPosition, sunTimes, lightingFor, lightingTimeline } from './sun.js';
import { fetchLiveWeather, fetchHourlyWeather } from './weather.js';
import { diagramSvg, airportSpots } from './diagram.js';
import { parseHash, buildHash } from './urlstate.js';
import { icon, renderIcons } from './icons.js';
import {
  CARDS, DEFAULT_LAYOUT, loadLayout, saveLayout, moveCard, switchColumn, setHidden, applyDragOrder, isDefault,
} from './layout.js';
import Sortable from '../vendor/sortablejs-1.15.7/sortable.esm.min.js';

// Sun times differ by only a couple of minutes across the four airports.
const LONDON_CENTRE = [51.5074, -0.1278];
const DEFAULT_WIND = { direction: 240, speed: 10, source: 'Default (weather unavailable)', description: '' };
const WEATHER_INTERVAL_MS = 5 * 60000;

// ---------------------------------------------------------------- state

const state = {
  route: { view: 'dashboard' },
  timeMode: 'live',          // 'live' | 'sim'
  simTime: null,             // Date
  windMode: 'auto',          // 'auto' | 'manual'
  manualWind: { direction: 240, speed: 10 },
  weather: {},               // live: { [code]: wind }
  weatherStatus: 'loading',  // 'loading' | 'ok' | 'error'
};
const hourlyCache = new Map(); // ymd -> { [code]: { [hour]: wind } }

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function now() {
  return state.timeMode === 'sim' && state.simTime ? state.simTime : new Date();
}

function focusCode() {
  return state.route.view === 'airport' ? state.route.code : 'LHR';
}

function windFor(code) {
  if (state.windMode === 'manual') return { ...state.manualWind, source: 'Manual', description: '' };
  if (state.timeMode === 'live') return state.weather[code] || DEFAULT_WIND;
  const p = londonParts(now());
  return hourlyCache.get(p.ymd)?.[code]?.[p.hour] || DEFAULT_WIND;
}

function allOps() {
  const t = now();
  const out = {};
  for (const code of AIRPORT_ORDER) out[code] = computeAirportOps(code, t, windFor(code));
  return out;
}

// ---------------------------------------------------------------- formatting helpers

const fmtDir = d => (d == null ? 'VRB' : `${String(Math.round(d)).padStart(3, '0')}°`);
const fmtWind = w => `${fmtDir(w.direction)} ${Math.round(w.speed)} kt${w.gust ? ` G${Math.round(w.gust)}` : ''}`;
const directionLabel = d => (d === 'westerly' ? 'Westerly Ops' : 'Easterly Ops');
const useLabel = u => ({ arrivals: 'Arrivals', departures: 'Departures', any: 'Arrivals & departures' }[u]);

function badgeHtml(ops, id = '') {
  const idAttr = id ? ` id="${id}"` : '';
  if (!ops.status.open) return `<span class="status-badge closed"${idAttr}>Closed</span>`;
  return `<span class="status-badge ${ops.direction}"${idAttr}>${directionLabel(ops.direction)}</span>`;
}

function runwayValue(list, cls) {
  return list.length
    ? `<span class="runway-value ${cls}">${list.map(esc).join(', ')}</span>`
    : '<span class="runway-value disabled-gray">—</span>';
}

function runwayRows(ops) {
  const ap = AIRPORTS[ops.code];
  const single = ap.runways.filter(r => !r.standby).length === 1;
  let html = '';
  if (single && ops.status.open && ops.arrivals[0] === ops.departures[0]) {
    html += `<div class="runway-row"><span class="runway-label">Arrivals & departures</span>${runwayValue(ops.arrivals, 'active-green')}</div>`;
  } else {
    html += `<div class="runway-row"><span class="runway-label">Arrivals</span>${runwayValue(ops.arrivals, 'active-green')}</div>`;
    html += `<div class="runway-row"><span class="runway-label">Departures</span>${runwayValue(ops.departures, 'active-blue')}</div>`;
  }
  if (ops.standby) {
    html += `<div class="runway-row"><span class="runway-label">Standby runway</span><span class="runway-value disabled-gray">${esc(ops.standby)}</span></div>`;
  }
  return `<div class="runways-status">${html}</div>`;
}

// Live aircraft are on Flightradar24; this site predicts from the wind and schedules.
function fr24Url(code) {
  const [lat, lon] = AIRPORTS[code].position;
  return `https://www.flightradar24.com/${lat.toFixed(2)},${lon.toFixed(2)}/12`;
}

function fr24Button(code) {
  return `
    <div class="live-check">
      <p class="desc-text">These runways are predicted from the wind and published schedules. Air traffic control also weighs things like a wet runway, gusts and the forecast, so check the live picture before you set off.</p>
      <a class="btn-secondary fr24-btn" href="${fr24Url(code)}" target="_blank" rel="noopener">
        ${icon('radar')} <span>Watch live on Flightradar24</span> ${icon('external-link')}
      </a>
    </div>`;
}

function windLine(ops) {
  const w = ops.wind;
  let comp = '';
  if (ops.components) {
    const { headwind, crosswind } = ops.components;
    const hw = Math.round(Math.abs(headwind));
    const xw = Math.round(Math.abs(crosswind));
    comp = ` · ${headwind >= 0 ? 'headwind' : 'tailwind'} ${hw} kt, crosswind ${xw} kt`;
  }
  return `<p class="wind-line">${icon('wind')} <span>${esc(fmtWind(w))} <span class="muted">(${esc(w.source)})</span>${comp}</span></p>`;
}

function alternationHtml(ops) {
  const a = ops.alternation;
  if (!a) return '';
  const westerly = ops.direction === 'westerly';
  const am = westerly ? `Land ${a.amLanding} / Depart ${a.amDeparture}` : 'Land 09L / Depart 09R';
  const pm = westerly ? `Land ${a.pmLanding} / Depart ${a.pmDeparture}` : 'Land 09L / Depart 09R';
  const wc = formatLondonDate(londonWallTimeToDate(`${a.weekCommencing}T12:00`));
  return `
    <p class="current-schedule-period">Week commencing ${esc(wc)}</p>
    <div class="respite-timeline">
      <div class="timeline-part ${a.period === 'am' ? 'active' : ''}">
        <span class="time-label">06:00 – 15:00</span><span class="timeline-value">${am}</span>
      </div>
      <div class="timeline-part ${a.period === 'pm' ? 'active' : ''}">
        <span class="time-label">15:00 – 23:30</span><span class="timeline-value">${pm}</span>
      </div>
    </div>
    <div class="preference-note">${icon('info')} <span>${westerly
      ? 'Westerly preference: Heathrow stays westerly unless the tailwind on 27 exceeds 5 kt.'
      : 'Easterly operations: alternation does not apply; arrivals use 09L.'}</span></div>`;
}

function spotConfigText(spot) {
  return spot.activeWhen.map(w => `${useLabel(w.use)} on ${w.runway}`).join(' or ');
}

function spotLighting(spot, t) {
  return lightingFor(spot.viewBearing, sunPosition(t, ...spot.position));
}

// ---------------------------------------------------------------- dashboard

function renderDashboard(opsAll) {
  $('airports-grid').innerHTML = AIRPORT_ORDER.map(code => {
    const ap = AIRPORTS[code];
    const ops = opsAll[code];
    const extra = code === 'LHR'
      ? `<div class="respite-schedule"><h4>${icon('calendar')} Alternation & Respite</h4>${alternationHtml(ops)}</div>`
      : '';
    return `
      <article class="airport-card glass-card">
        <div class="airport-header">
          <div class="airport-title">
            <h3>${esc(ap.fullName)}</h3>
            <span class="airport-code">${ap.code} / ${ap.icao}</span>
          </div>
          ${badgeHtml(ops)}
        </div>
        ${runwayRows(ops)}
        ${windLine(ops)}
        <p class="hours-line ${ops.status.open ? '' : 'warning-text'}">${icon('clock')} <span>${esc(ops.status.label)}</span></p>
        ${extra}
        <a href="#/${code.toLowerCase()}" class="card-corner-link" aria-label="${esc(ap.fullName)}: runways, map and spotting locations">
          ${icon('arrow-up-right')}
        </a>
      </article>`;
  }).join('');
}

// ---------------------------------------------------------------- airport view

let leaflet = null; // { map, runways: Map, spots: Map, code }

// Card markup for the airport page, keyed by layout id.
function airportCards(code) {
  const ap = AIRPORTS[code];
  const cards = {
    runways: `
      <h3>${icon('plane-takeoff')} Active Runways</h3>
      <div id="d-runways"></div>
      <p class="hours-line" id="d-status"></p>
      ${fr24Button(code)}`,
    wind: `
      <h3>${icon('wind')} Wind at ${esc(ap.name)}</h3>
      <div id="d-wind"></div>`,
    tips: `
      <h3>${icon('lightbulb')} Good to Know</h3>
      <ul class="tip-grid">
        ${ap.tips.map(t => `
          <li class="tip-tile">
            <span class="tip-icon">${icon(t.icon)}</span>
            <span><strong>${esc(t.title)}</strong>${esc(t.text)}</span>
          </li>`).join('')}
      </ul>`,
    light: `
      <h3>${icon('sun')} Light at the Spots</h3>
      <div id="d-light"></div>`,
    spots: `
      <h3>${icon('map-pin')} Spotting Locations</h3>
      <div class="spotting-list" id="d-spots"></div>`,
    diagram: `
      <div class="map-card-header">
        <h3>${icon('git-commit-horizontal')} Runway Diagram</h3>
        <div id="d-preview" class="preview-toggle"></div>
      </div>
      <div class="airport-diagram" id="d-diagram"></div>
      <ul class="legend dg-legend" aria-label="Diagram key">
        <li class="legend-item"><span class="key-line arrival"></span> Landing</li>
        <li class="legend-item"><span class="key-line departure"></span> Departing</li>
        <li class="legend-item"><span class="key-line mixed"></span> Same runway for both</li>
        <li class="legend-item"><span class="key-line idle"></span> Not in use</li>
        <li class="legend-item"><span class="key-pin">1</span> Spot (bright = good now, wedge = where you face)</li>
      </ul>
      <div class="spot-key" id="d-spot-key"></div>`,
    map: `
      <div class="map-card-header">
        <h3>${icon('map')} Map</h3>
      </div>
      <div class="leaflet-host" id="d-map" role="region" aria-label="Map of ${esc(ap.name)} with spotting locations"></div>
      <div class="map-tips">${icon('info')}<span>Select a pin for photos, directions and lighting. Bright pins suit the current runway configuration.</span></div>`,
  };
  if (code === 'LHR') {
    cards.alternation = `
      <h3>${icon('calendar')} Alternation & Respite</h3>
      <div id="d-alternation"></div>`;
  }
  return cards;
}

// Toolbar shown on each card while editing the layout.
function cardTools(id) {
  const name = esc(CARDS[id]);
  return `
    <div class="card-tools">
      <span class="card-handle" title="Drag to move" aria-hidden="true">${icon('grip-vertical')}</span>
      <span class="card-tools-spacer"></span>
      <button type="button" class="card-tool" data-layout-action="up" data-card="${id}" aria-label="Move ${name} up" title="Move up">${icon('arrow-up')}</button>
      <button type="button" class="card-tool" data-layout-action="down" data-card="${id}" aria-label="Move ${name} down" title="Move down">${icon('arrow-down')}</button>
      <button type="button" class="card-tool" data-layout-action="column" data-card="${id}" aria-label="Move ${name} to the other column" title="Move to the other column (top or bottom section on small screens)">${icon('arrow-left-right')}</button>
      <button type="button" class="card-tool" data-layout-action="hide" data-card="${id}" aria-label="Hide ${name}" title="Hide">${icon('eye-off')}</button>
    </div>`;
}

function buildAirportView(code) {
  const ap = AIRPORTS[code];
  const cards = airportCards(code);
  const section = id => `
    <section class="glass-card ${id === 'diagram' || id === 'map' ? 'map-card' : 'detail-card'}" data-card="${id}" aria-label="${esc(CARDS[id])}">
      ${cardTools(id)}
      ${cards[id]}
    </section>`;
  $('view-airport').innerHTML = `
    <div class="detail-header glass-card">
      <a href="#/" class="back-link">${icon('chevron-left')} Back to Dashboard</a>
      <div class="detail-title-area">
        <h2>${esc(ap.fullName)}</h2>
        <span id="d-badge"></span>
      </div>
      <div class="detail-header-end">
        <span class="airport-code-large">${ap.code} / ${ap.icao}</span>
        <button type="button" class="btn-secondary layout-toggle" id="layout-toggle" aria-pressed="false">${icon('layout-dashboard')} <span>Edit layout</span></button>
      </div>
    </div>
    <div class="layout-bar glass-card" id="layout-bar" hidden>
      <p>${icon('move')} <span>Drag cards by the handle, or use the arrow buttons. Your layout is saved in this browser and used for every airport.</span></p>
      <div class="layout-hidden" id="layout-hidden"></div>
      <div class="layout-bar-actions">
        <button type="button" class="btn-secondary" id="layout-reset">${icon('rotate-ccw')} <span>Reset layout</span></button>
        <button type="button" class="btn-secondary layout-done" id="layout-done">${icon('check')} <span>Done</span></button>
      </div>
    </div>
    <div class="detail-grid">
      <div class="detail-info-pane" data-column="left">${Object.keys(cards).map(section).join('')}</div>
      <div class="detail-map-pane" data-column="right"></div>
    </div>`;
  initLeaflet(code);
  applyLayout();
  initSortable();
  setEditing(editingLayout);
}

// ---------------------------------------------------------------- customisable layout

let layout = loadLayout();
let editingLayout = false;
let sortables = [];

/** Cards present on this page and not hidden, in either column. */
function shownCards() {
  return [...document.querySelectorAll('#view-airport [data-card]')]
    .map(el => el.dataset.card)
    .filter(id => !layout.hidden.includes(id));
}

/** Put each card in its column and order, hide hidden ones, refresh the controls. */
function applyLayout() {
  const view = $('view-airport');
  for (const col of ['left', 'right']) {
    const host = view.querySelector(`[data-column="${col}"]`);
    for (const id of layout[col]) {
      const el = view.querySelector(`section[data-card="${id}"]`);
      if (el) host.appendChild(el);
    }
  }
  const shown = shownCards();
  for (const el of view.querySelectorAll('section[data-card]')) {
    el.hidden = layout.hidden.includes(el.dataset.card);
  }
  for (const col of ['left', 'right']) {
    const ids = layout[col].filter(id => shown.includes(id));
    ids.forEach((id, i) => {
      const el = view.querySelector(`section[data-card="${id}"]`);
      el.querySelector('[data-layout-action="up"]').disabled = i === 0;
      el.querySelector('[data-layout-action="down"]').disabled = i === ids.length - 1;
    });
  }
  const hiddenHere = layout.hidden.filter(id => view.querySelector(`section[data-card="${id}"]`));
  $('layout-hidden').innerHTML = hiddenHere.length
    ? `<span class="muted small">Hidden:</span> ${hiddenHere.map(id => `<button type="button" class="spot-chip" data-layout-action="show" data-card="${id}">${icon('eye')} ${esc(CARDS[id])}</button>`).join('')}`
    : '';
  $('layout-reset').disabled = isDefault(layout);
  // Leaflet measures its container once; tell it when the card moves or resizes.
  if (leaflet) requestAnimationFrame(() => leaflet?.map.invalidateSize());
}

function updateLayout(next, message) {
  layout = next;
  saveLayout(layout);
  applyLayout();
  if (message) toast(message);
}

function setEditing(on) {
  editingLayout = on;
  const view = $('view-airport');
  view.classList.toggle('editing-layout', on);
  $('layout-bar').hidden = !on;
  const btn = $('layout-toggle');
  btn.setAttribute('aria-pressed', String(on));
  sortables.forEach(sb => sb.option('disabled', !on));
  if (leaflet) requestAnimationFrame(() => leaflet?.map.invalidateSize());
}

function initSortable() {
  sortables.forEach(sb => sb.destroy());
  sortables = [...document.querySelectorAll('#view-airport [data-column]')].map(host => Sortable.create(host, {
    group: 'airport-cards',
    handle: '.card-handle',
    draggable: 'section[data-card]',
    animation: 150,
    ghostClass: 'card-ghost',
    // Sortable's own pointer dragging: consistent on mouse and touch, and not
    // subject to browser quirks in native drag-and-drop.
    forceFallback: true,
    fallbackOnBody: true,
    fallbackTolerance: 3,
    scroll: true,
    bubbleScroll: true,
    disabled: !editingLayout,
    onEnd: () => {
      const shown = shownCards();
      const order = col => [...document.querySelectorAll(`#view-airport [data-column="${col}"] > section[data-card]`)]
        .map(el => el.dataset.card).filter(id => shown.includes(id));
      let next = applyDragOrder(layout, 'left', order('left'), shown);
      next = applyDragOrder(next, 'right', order('right'), shown);
      updateLayout(next);
    },
  }));
}

const normaliseDefault = () => ({ left: [...DEFAULT_LAYOUT.left], right: [...DEFAULT_LAYOUT.right], hidden: [] });

function handleLayoutAction(btn) {
  const { layoutAction: action, card: id } = btn.dataset;
  const name = CARDS[id];
  if (action === 'up' || action === 'down') {
    updateLayout(moveCard(layout, id, action === 'up' ? -1 : 1, shownCards()), `${name} moved ${action}`);
    // Keep keyboard focus on the card that moved.
    const section = document.querySelector(`#view-airport section[data-card="${id}"]`);
    const same = section.querySelector(`[data-layout-action="${action}"]`);
    (same.disabled ? section.querySelector(`[data-layout-action="${action === 'up' ? 'down' : 'up'}"]`) : same).focus();
  } else if (action === 'column') {
    updateLayout(switchColumn(layout, id), `${name} moved to the other column`);
    document.querySelector(`#view-airport section[data-card="${id}"] [data-layout-action="column"]`).focus();
  } else if (action === 'hide') {
    updateLayout(setHidden(layout, id, true), `${name} hidden`);
    $('layout-done').focus();
  } else if (action === 'show') {
    updateLayout(setHidden(layout, id, false), `${name} shown`);
    document.querySelector(`#view-airport section[data-card="${id}"] [data-layout-action="hide"]`).focus();
  }
}

function renderAirportView(code, ops) {
  const t = now();
  $('d-badge').innerHTML = badgeHtml(ops);
  $('d-runways').innerHTML = runwayRows(ops);
  $('d-status').className = `hours-line ${ops.status.open ? '' : 'warning-text'}`;
  $('d-status').innerHTML = `${icon('clock')} <span>${esc(ops.status.label)}</span>`;
  if ($('d-alternation')) $('d-alternation').innerHTML = alternationHtml(ops);

  const w = ops.wind;
  const reason = {
    calm: 'Calm or variable wind: the preferred westerly direction is used.',
    preference: `A ${Math.round(ops.choice.tailwindOnPreferred)} kt tailwind is within the limit, so the preferred direction is kept.`,
    'into-wind': 'Aircraft are landing into the wind.',
    tailwind: `The tailwind on the preferred runway (${Math.round(ops.choice.tailwindOnPreferred)} kt) is too strong, so operations switched direction.`,
  }[ops.choice.reason];
  $('d-wind').innerHTML = `
    ${windLine(ops)}
    <p class="desc-text">${esc(reason)}</p>`;

  $('d-spots').innerHTML = airportSpots(code).map((spot, i) => {
    const active = isSpotActive(spot, ops);
    const light = spotLighting(spot, t);
    return `
      <button type="button" class="spot-list-item glass-card ${active ? 'active-spot' : 'inactive-spot'}" data-spot="${spot.id}">
        <span class="spot-item-header">
          <span class="spot-item-name"><span class="spot-num ${active ? 'active' : ''}" aria-hidden="true">${i + 1}</span>${esc(spot.name)}</span>
          <span class="spot-status-pill ${active ? 'active' : 'inactive'}">
            ${active ? `${icon('circle-check')} Good now` : `${icon('circle-x')} Not now`}
          </span>
        </span>
        <span class="spot-item-desc">${esc(spot.description)}</span>
        <span class="spot-item-config">${icon('compass')} Best: ${esc(spotConfigText(spot))}</span>
        <span class="light-pill light-${light.key}">${icon('sun')} ${esc(light.label)}</span>
      </button>`;
  }).join('');

  renderDiagram(code, ops);
  renderLight(code);
  updateLeaflet(code, ops);
}

// ---------------------------------------------------------------- runway diagram

// Heathrow only: preview the other half of the day's alternation ('am' | 'pm' | null).
let diagramPreview = null;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function renderDiagram(code, ops) {
  let shown = ops;
  let caption = null;
  const alt = ops.alternation;
  const canPreview = code === 'LHR' && ops.status.open && ops.direction === 'westerly' && (alt.period === 'am' || alt.period === 'pm');
  if (!canPreview) diagramPreview = null;

  if (canPreview && diagramPreview && diagramPreview !== alt.period) {
    const ymd = londonParts(now()).ymd;
    const at = londonWallTimeToDate(`${ymd}T${diagramPreview === 'am' ? '10:00' : '16:00'}`);
    shown = computeAirportOps(code, at, ops.wind);
    caption = diagramPreview === 'am' ? 'PREVIEW 06:00–15:00' : 'PREVIEW FROM 15:00';
  }

  $('d-preview').innerHTML = canPreview ? `
    <div class="toggle-container" role="group" aria-label="Show runways for">
      ${['am', 'pm'].map(p => {
        const selected = (diagramPreview || alt.period) === p;
        const label = p === 'am' ? '06:00–15:00' : '15:00–23:30';
        return `<button type="button" class="toggle-btn ${selected ? 'active' : ''}" aria-pressed="${selected}" data-preview="${p}">${label}${alt.period === p ? ' · now' : ''}</button>`;
      }).join('')}
    </div>` : '';

  const svg = diagramSvg(code, shown, { animate: !reducedMotion.matches, preview: caption });
  const host = $('d-diagram');
  // Only replace the SVG when it changes, so the plane animation doesn't restart.
  if (host.dataset.svg !== svg) {
    host.innerHTML = svg;
    host.dataset.svg = svg;
  }

  $('d-spot-key').innerHTML = airportSpots(code).map((spot, i) => {
    const active = isSpotActive(spot, shown);
    return `<button type="button" class="spot-chip ${active ? 'active' : ''}" data-spot="${spot.id}"><span class="spot-num ${active ? 'active' : ''}">${i + 1}</span>${esc(spot.name)}</button>`;
  }).join('');
}

// ---------------------------------------------------------------- Leaflet map

function initLeaflet(code) {
  if (leaflet) { leaflet.map.remove(); leaflet = null; }
  const L = window.L;
  const host = $('d-map');
  if (!L || !host) return;
  const ap = AIRPORTS[code];
  const map = L.map(host, { scrollWheelZoom: false, zoomControl: true }).setView(ap.position, 13);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

  const runways = new Map();
  for (const rw of ap.runways) {
    const line = L.polyline(Object.values(rw.ends).map(e => e.threshold), { weight: 6, color: '#64748b', opacity: 0.9 }).addTo(map);
    runways.set(rw, line);
  }
  const spots = new Map();
  const bounds = L.latLngBounds(ap.runways.flatMap(r => Object.values(r.ends).map(e => e.threshold)));
  airportSpots(code).forEach((s, i) => {
    const m = L.marker(s.position, {
      icon: L.divIcon({ html: `<span class="spot-num map-pin">${i + 1}</span>`, className: 'spot-marker', iconSize: [24, 24], iconAnchor: [12, 12] }),
      title: s.name,
      alt: s.name,
    })
      .addTo(map)
      .bindTooltip(`${i + 1}. ${esc(s.name)}`)
      .on('click', () => openSpotterModal(s.id));
    spots.set(s.id, m);
    bounds.extend(s.position);
  });
  map.fitBounds(bounds.pad(0.25));
  leaflet = { map, runways, spots, code };
}

function updateLeaflet(code, ops) {
  if (!leaflet || leaflet.code !== code) return;
  for (const [rw, line] of leaflet.runways) {
    const ids = Object.keys(rw.ends);
    const arr = ids.some(id => ops.arrivals.includes(id));
    const dep = ids.some(id => ops.departures.includes(id));
    const color = rw.standby ? '#334155' : arr ? '#10b981' : dep ? '#38bdf8' : '#64748b';
    line.setStyle({ color });
  }
  for (const s of SPOTS.filter(x => x.airport === code)) {
    const active = isSpotActive(s, ops);
    leaflet.spots.get(s.id)?.getElement()?.querySelector('.spot-num')?.classList.toggle('active', active);
  }
}

// ---------------------------------------------------------------- light at the spots

function renderLight(code) {
  const el = $('d-light');
  if (!el) return;
  const ap = AIRPORTS[code];
  const t = now();
  const noon = londonWallTimeToDate(`${londonParts(t).ymd}T12:00`);
  const times = sunTimes(noon, ...ap.position);
  const c = d => (d ? formatLondonClock(d, false) : '—');
  if (!times.sunrise || !times.sunset) {
    el.innerHTML = '<p class="desc-text">No sunrise or sunset today.</p>';
    return;
  }
  const span = times.sunset - times.sunrise;
  const pct = d => Math.min(100, Math.max(0, ((d - times.sunrise) / span) * 100));
  const nowMarker = t >= times.sunrise && t <= times.sunset
    ? `<span class="lt-now" style="left:${pct(t).toFixed(2)}%"></span>` : '';

  const rows = airportSpots(code).map((spot, i) => {
    const tl = lightingTimeline(spot.position, spot.viewBearing, noon);
    const best = tl.best.length
      ? `Front-lit ${tl.best.map(b => `${c(b.start)}–${c(b.end)}`).join(', ')}`
      : 'Not front-lit today';
    const segs = tl.segments.map(sg => {
      const left = pct(sg.start);
      return `<span class="lt-seg lt-${sg.key}" style="left:${left.toFixed(2)}%;width:${(pct(sg.end) - left).toFixed(2)}%"></span>`;
    }).join('');
    const nowLight = spotLighting(spot, t);
    return `
      <li class="lt-row">
        <div class="lt-head">
          <span class="spot-num active" aria-hidden="true">${i + 1}</span>
          <span class="lt-name">${esc(spot.name)}</span>
          <span class="lt-best ${tl.best.length ? '' : 'muted'}">${esc(best)}</span>
        </div>
        <div class="lt-bar" role="img" aria-label="${esc(spot.name)}: ${esc(best)}. Now: ${esc(nowLight.label)}.">${segs}${nowMarker}</div>
      </li>`;
  }).join('');

  el.innerHTML = `
    <p class="lt-summary">Sunrise <strong>${c(times.sunrise)}</strong> · golden hour until ${c(times.goldenMorningEnd)} and from ${c(times.goldenEveningStart)} · sunset <strong>${c(times.sunset)}</strong></p>
    <ul class="lt-list">${rows}</ul>
    <div class="lt-axis" aria-hidden="true"><span>${c(times.sunrise)}</span><span>${c(times.solarNoon)}</span><span>${c(times.sunset)}</span></div>
    <ul class="legend lt-legend" aria-label="Light key">
      <li class="legend-item"><span class="lt-key lt-front"></span> Front-lit (sun behind you)</li>
      <li class="legend-item"><span class="lt-key lt-side"></span> Side-lit</li>
      <li class="legend-item"><span class="lt-key lt-back"></span> Backlit</li>
      ${nowMarker ? '<li class="legend-item"><span class="lt-key lt-now-key"></span> Now</li>' : ''}
    </ul>`;
}

// ---------------------------------------------------------------- sidebar

function renderWindPanel() {
  const code = focusCode();
  const w = windFor(code);
  const dir = w.direction;
  $('wind-desc').textContent = state.windMode === 'manual'
    ? 'Manual wind applies to every airport.'
    : `Showing the wind at ${AIRPORTS[code].name}. Each airport uses its own wind.`;
  $('wind-direction-deg').textContent = fmtDir(dir);
  $('wind-direction-cardinal').textContent = dir == null ? 'Variable' : cardinal(dir);
  $('val-wind-direction').textContent = fmtDir(dir);
  $('val-wind-speed').textContent = `${Math.round(w.speed)} kt${w.gust ? ` (gusts ${Math.round(w.gust)})` : ''}`;
  // The arrow shows where the wind blows TO, so it points opposite the "from" direction.
  $('wind-arrow-wrapper').style.transform = `rotate(${(dir ?? 0) + 180}deg)`;
  $('wind-arrow-wrapper').classList.toggle('hidden', dir == null);
  const compass = $('wind-compass');
  compass.setAttribute('aria-valuenow', String(Math.round(dir ?? 0)));
  compass.setAttribute('aria-valuetext', dir == null ? 'Variable' : `${Math.round(dir)} degrees, ${cardinal(dir)}`);
  const dirInput = $('input-wind-direction');
  const spdInput = $('input-wind-speed');
  if (document.activeElement !== dirInput && dir != null) dirInput.value = Math.round(dir);
  if (document.activeElement !== spdInput) spdInput.value = Math.round(w.speed);
  $('wind-warning-message').classList.toggle('hidden', Math.max(w.speed, w.gust || 0) < 25);

  setPressed('btn-mode-auto', state.windMode === 'auto');
  setPressed('btn-mode-manual', state.windMode === 'manual');
}

function renderWeatherWidget() {
  const code = focusCode();
  $('weather-label').textContent = `Weather · ${AIRPORTS[code].name}`;
  let text;
  if (state.windMode === 'manual') text = `Manual wind · ${fmtWind(state.manualWind)}`;
  else if (state.weatherStatus === 'loading') text = 'Fetching…';
  else {
    const w = windFor(code);
    const sky = w.sky || w.description;
    const temp = w.temp != null ? ` ${Math.round(w.temp)}°C` : '';
    text = w === DEFAULT_WIND ? 'Weather unavailable · assuming 240° 10 kt' : `${sky ? `${sky}${temp} · ` : temp ? `${temp} · ` : ''}${fmtWind(w)} (${w.source})`;
  }
  $('weather-value').textContent = text;
}

function renderClock() {
  const t = now();
  const sim = state.timeMode === 'sim';
  $('time-label').textContent = sim ? 'Simulated (UK)' : 'London Time';
  $('local-time-value').textContent = sim
    ? `${formatLondonDate(t, { weekday: 'short', day: 'numeric', month: 'short' })} ${formatLondonClock(t, false)}`
    : formatLondonClock(t);
  $('time-display').classList.toggle('simulated-active', sim);
  $('btn-reset-time').classList.toggle('hidden', !sim);
  setPressed('btn-time-live', !sim);
  setPressed('btn-time-sim', sim);
  const input = $('custom-time-input');
  input.disabled = !sim;
  if (sim && document.activeElement !== input) input.value = dateToLondonInput(t);
  if (!sim) input.value = '';
}

function renderSunPanel() {
  const t = now();
  const noon = londonWallTimeToDate(`${londonParts(t).ymd}T12:00`);
  const times = sunTimes(noon, ...LONDON_CENTRE);
  const pos = sunPosition(t, ...LONDON_CENTRE);
  const c = d => (d ? formatLondonClock(d, false) : '—');
  $('sun-grid').innerHTML = `
    <div><dt>${icon('sunrise')} Sunrise</dt><dd>${c(times.sunrise)}</dd></div>
    <div><dt>${icon('sunset')} Sunset</dt><dd>${c(times.sunset)}</dd></div>
    <div><dt>Golden hour (am)</dt><dd>${c(times.sunrise)}–${c(times.goldenMorningEnd)}</dd></div>
    <div><dt>Golden hour (pm)</dt><dd>${c(times.goldenEveningStart)}–${c(times.sunset)}</dd></div>
    <div class="span2"><dt>Sun now</dt><dd>${pos.elevation < 0 ? 'Below the horizon' : `${Math.round(pos.azimuth)}° (${cardinal(pos.azimuth)}), ${Math.round(pos.elevation)}° high`}</dd></div>`;
}

function setPressed(id, on) {
  const el = $(id);
  el.classList.toggle('active', on);
  el.setAttribute('aria-pressed', String(on));
}

// ---------------------------------------------------------------- render loop

let renderQueued = false;
let lastSignature = '';
let builtRoute = '';

function scheduleRender(force = false) {
  if (force) lastSignature = '';
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; render(); });
}

function render() {
  renderClock();
  const opsAll = allOps();
  const t = now();
  const signature = JSON.stringify([
    state.route, state.windMode, state.timeMode, state.weatherStatus,
    AIRPORT_ORDER.map(c => [opsAll[c].arrivals, opsAll[c].departures, opsAll[c].status.phase, opsAll[c].status.label,
      opsAll[c].alternation?.period, opsAll[c].alternation?.weekCommencing, opsAll[c].wind]),
    Math.floor(t.getTime() / 300000), // sun/lighting refresh every 5 minutes
  ]);
  if (signature === lastSignature) return;
  lastSignature = signature;

  renderWindPanel();
  renderWeatherWidget();
  renderSunPanel();

  const routeKey = JSON.stringify(state.route);
  if (routeKey !== builtRoute) {
    builtRoute = routeKey;
    for (const id of ['view-dashboard', 'view-airport', 'view-notfound']) $(id).classList.add('hidden');
    if (state.route.view !== 'airport' && leaflet) { leaflet.map.remove(); leaflet = null; }
    if (state.route.view === 'airport') {
      $('view-airport').classList.remove('hidden');
      buildAirportView(state.route.code);
      document.title = `${AIRPORTS[state.route.code].fullName} runways & spotting · AeroSpot`;
    } else if (state.route.view === 'dashboard') {
      $('view-dashboard').classList.remove('hidden');
      document.title = 'AeroSpot - London Airport Operations & Plane Spotting Dashboard';
    } else {
      $('view-notfound').classList.remove('hidden');
      document.title = 'Not found · AeroSpot';
    }
  }

  if (state.route.view === 'dashboard') renderDashboard(opsAll);
  if (state.route.view === 'airport') renderAirportView(state.route.code, opsAll[state.route.code]);
  syncUrl();
}

// ---------------------------------------------------------------- URL state

function syncUrl() {
  const hash = buildHash({
    route: state.route,
    time: state.timeMode === 'sim' && state.simTime ? dateToLondonInput(state.simTime) : null,
    wind: state.windMode === 'manual' ? state.manualWind : null,
  });
  if (state.route.view !== 'notfound' && hash !== location.hash) history.replaceState(null, '', hash);
}

function applyHash() {
  const parsed = parseHash(location.hash);
  const routeChanged = JSON.stringify(parsed.route) !== JSON.stringify(state.route);
  state.route = parsed.route;
  // Missing parameters keep the current state, so in-app links preserve the simulation.
  if (parsed.time) {
    const d = londonWallTimeToDate(parsed.time);
    if (state.timeMode !== 'sim' || d.getTime() !== state.simTime?.getTime()) {
      state.timeMode = 'sim';
      state.simTime = d;
      refreshWeather();
    }
  }
  if (parsed.wind) {
    state.windMode = 'manual';
    state.manualWind = parsed.wind;
  }
  if (routeChanged) {
    diagramPreview = null;
    editingLayout = false;
    if (state.route.view !== 'dashboard') $('main-content').focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }
  scheduleRender(true);
}

// ---------------------------------------------------------------- weather

let weatherController = null;
let lastLiveWeather = 0; // when live weather was last requested (ms)
let lastLiveWeatherOk = 0; // when live weather last arrived (ms)
// A failed refresh keeps the last reading this long, so weak signal doesn't swap real wind for the default.
const WEATHER_STALE_MS = 30 * 60000;

async function refreshWeather() {
  weatherController?.abort();
  const ctrl = new AbortController();
  weatherController = ctrl;
  try {
    if (state.timeMode === 'live') {
      lastLiveWeather = Date.now();
      state.weatherStatus = 'loading';
      scheduleRender(true);
      const data = await fetchLiveWeather({ signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      state.weather = data;
      lastLiveWeatherOk = Date.now();
    } else {
      const ymd = londonParts(now()).ymd;
      if (!hourlyCache.has(ymd)) {
        state.weatherStatus = 'loading';
        scheduleRender(true);
        const data = await fetchHourlyWeather(ymd, { signal: ctrl.signal });
        if (ctrl.signal.aborted) return;
        hourlyCache.set(ymd, data);
      }
    }
    state.weatherStatus = 'ok';
  } catch (err) {
    if (ctrl.signal.aborted) return;
    console.warn('Weather unavailable', err);
    state.weatherStatus = 'error';
    if (state.timeMode === 'live' && Date.now() - lastLiveWeatherOk > WEATHER_STALE_MS) state.weather = {};
  }
  scheduleRender(true);
}

// ---------------------------------------------------------------- actions

function setManualWind(patch) {
  if (state.windMode !== 'manual') {
    const cur = windFor(focusCode());
    state.manualWind = { direction: cur.direction ?? 240, speed: Math.round(cur.speed) };
    state.windMode = 'manual';
  }
  state.manualWind = { ...state.manualWind, ...patch };
  state.manualWind.direction = norm360(Math.round(state.manualWind.direction));
  scheduleRender(true);
}

function setWindMode(mode) {
  if (mode === 'manual') setManualWind({});
  else {
    state.windMode = 'auto';
    refreshWeather();
    scheduleRender(true);
  }
}

function setTimeMode(mode) {
  if (mode === 'sim') {
    state.simTime = state.simTime || new Date(Math.floor(Date.now() / 60000) * 60000);
    state.timeMode = 'sim';
  } else {
    state.timeMode = 'live';
    state.simTime = null;
  }
  refreshWeather();
  scheduleRender(true);
}

function setSimTime(value) {
  const d = londonWallTimeToDate(value);
  if (!d) return;
  state.timeMode = 'sim';
  state.simTime = d;
  refreshWeather();
  scheduleRender(true);
}

function openSpotterModal(id) {
  const spot = SPOTS.find(s => s.id === id);
  if (!spot) return;
  const ops = allOps()[spot.airport];
  const active = isSpotActive(spot, ops);
  const light = spotLighting(spot, now());
  $('modal-spot-name').textContent = spot.name;
  $('modal-spot-airport').textContent = AIRPORTS[spot.airport].fullName;
  $('modal-spot-description').textContent = spot.description;
  $('modal-spot-config').textContent = spotConfigText(spot);
  $('modal-spot-access').textContent = spot.access;
  $('modal-spot-tips').textContent = spot.tips;
  $('modal-image-note').textContent = spot.imageNote || '';
  const img = $('modal-spot-image');
  img.src = spot.image;
  img.alt = `${spot.name} (${spot.imageNote || 'photo'})`;
  $('modal-spot-status').innerHTML = `
    <span class="spot-status-pill ${active ? 'active' : 'inactive'}">${active ? `${icon('circle-check')} Good now` : `${icon('circle-x')} Not suited to the current runways`}</span>
    <span class="light-pill light-${light.key}">${icon('sun')} ${esc(light.label)}</span>`;
  $('modal-directions').href = `https://www.google.com/maps/dir/?api=1&destination=${spot.position[0]},${spot.position[1]}`;
  $('spotter-modal').showModal();
}

async function copyLink() {
  syncUrl();
  try {
    await navigator.clipboard.writeText(location.href);
    toast('Link copied');
  } catch {
    toast('Copy the address bar to share this view');
  }
}

let toastTimer = null;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2500);
}

// ---------------------------------------------------------------- wiring

function initCompass() {
  const compass = $('wind-compass');
  let dragging = false;
  const fromPointer = e => {
    const r = compass.getBoundingClientRect();
    const deg = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI + 90;
    setManualWind({ direction: deg });
  };
  compass.addEventListener('pointerdown', e => {
    dragging = true;
    compass.setPointerCapture(e.pointerId);
    fromPointer(e);
  });
  compass.addEventListener('pointermove', e => { if (dragging) fromPointer(e); });
  const end = () => { dragging = false; };
  compass.addEventListener('pointerup', end);
  compass.addEventListener('pointercancel', end);
  compass.addEventListener('keydown', e => {
    const step = e.shiftKey ? 1 : 5;
    const cur = windFor(focusCode()).direction ?? 240;
    const map = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step, PageUp: 45, PageDown: -45 };
    if (e.key in map) {
      e.preventDefault();
      setManualWind({ direction: cur + map[e.key] });
    }
  });
}

function init() {
  renderIcons();

  $('btn-mode-auto').addEventListener('click', () => setWindMode('auto'));
  $('btn-mode-manual').addEventListener('click', () => setWindMode('manual'));
  $('input-wind-direction').addEventListener('input', e => setManualWind({ direction: Number(e.target.value) }));
  $('input-wind-speed').addEventListener('input', e => setManualWind({ speed: Number(e.target.value) }));
  $('btn-time-live').addEventListener('click', () => setTimeMode('live'));
  $('btn-time-sim').addEventListener('click', () => setTimeMode('sim'));
  $('btn-reset-time').addEventListener('click', () => setTimeMode('live'));
  $('custom-time-input').addEventListener('change', e => setSimTime(e.target.value));
  $('btn-share').addEventListener('click', copyLink);
  initCompass();

  // Spot buttons and diagram pins (event delegation).
  const openFromEvent = e => {
    const preview = e.target.closest('[data-preview]');
    if (preview) {
      diagramPreview = preview.dataset.preview;
      scheduleRender(true);
      return;
    }
    const target = e.target.closest('[data-spot]');
    if (target) openSpotterModal(target.dataset.spot);
  };
  $('view-airport').addEventListener('click', e => {
    const layoutBtn = e.target.closest('[data-layout-action]');
    if (layoutBtn) return handleLayoutAction(layoutBtn);
    if (e.target.closest('#layout-toggle')) return setEditing(!editingLayout);
    if (e.target.closest('#layout-done')) {
      setEditing(false);
      $('layout-toggle').focus();
      return;
    }
    if (e.target.closest('#layout-reset')) {
      updateLayout(normaliseDefault(), 'Layout reset');
      return;
    }
    openFromEvent(e);
  });
  // Escape leaves layout editing from anywhere on the page (the spot dialog
  // handles its own Escape).
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && editingLayout && !$('spotter-modal').open && $('layout-toggle')) {
      setEditing(false);
      $('layout-toggle').focus();
    }
  });
  $('view-airport').addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('g[data-spot]')) {
      e.preventDefault();
      openFromEvent(e);
    }
  });

  const modal = $('spotter-modal');
  $('modal-close').addEventListener('click', () => modal.close());
  modal.addEventListener('click', e => { if (e.target === modal) modal.close(); });

  window.addEventListener('hashchange', applyHash);
  document.addEventListener('visibilitychange', () => {
    // Nothing is fetched while the page isn't visible; catch up on return.
    if (!document.hidden && state.timeMode === 'live' && state.windMode === 'auto' &&
        Date.now() - lastLiveWeather >= WEATHER_INTERVAL_MS) refreshWeather();
  });

  applyHash();
  refreshWeather();
  setInterval(() => {
    if (state.timeMode === 'live') { renderClock(); scheduleRender(); }
  }, 1000);
  setInterval(() => {
    if (state.timeMode === 'live' && state.windMode === 'auto' && !document.hidden) refreshWeather();
  }, WEATHER_INTERVAL_MS);

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('Service worker registration failed', err));
  }
}

init();
