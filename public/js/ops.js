// Operations engine: pure functions that turn (airport, time, wind) into the
// runway configuration. No DOM access here so it can be unit-tested in Node.

import { AIRPORTS, OPERATING_HOURS, HEATHROW_ALTERNATION } from './data.js';
import { londonParts, hhmmToMinutes, daysBetweenYmd, addDaysYmd } from './time.js';

const DEG = Math.PI / 180;

/** Normalise an angle to [0, 360). */
export function norm360(deg) {
  return ((deg % 360) + 360) % 360;
}

/**
 * Head/crosswind components for a runway end.
 * Wind direction is where the wind blows FROM (meteorological convention).
 * Positive headwind = wind on the nose; negative = tailwind.
 */
export function windComponents(windDirection, windSpeed, runwayHeading) {
  const angle = (windDirection - runwayHeading) * DEG;
  return {
    headwind: windSpeed * Math.cos(angle),
    crosswind: windSpeed * Math.sin(angle),
  };
}

export function findRunwayEnd(code, endId) {
  for (const rw of AIRPORTS[code].runways) {
    if (rw.ends[endId]) return { runway: rw, end: rw.ends[endId], id: endId };
  }
  return null;
}

function mainRunway(airport) {
  return airport.runways.find(r => !r.standby);
}

function endFor(runway, direction) {
  const id = Object.keys(runway.ends).find(k => runway.ends[k].direction === direction);
  return { id, ...runway.ends[id] };
}

/**
 * Choose westerly or easterly operations for an airport.
 * The preferred direction is kept while its tailwind component stays within the
 * airport's limit (Heathrow: 5 kt). Calm or variable wind keeps the preference.
 * @param wind {direction: number|null, speed: number}
 */
export function chooseDirection(code, wind) {
  const airport = AIRPORTS[code];
  const preferred = airport.preferredDirection;
  const other = preferred === 'westerly' ? 'easterly' : 'westerly';
  const prefEnd = endFor(mainRunway(airport), preferred);

  if (wind.direction == null || !(wind.speed > 0)) {
    return { direction: preferred, tailwindOnPreferred: 0, reason: 'calm' };
  }
  const { headwind } = windComponents(wind.direction, wind.speed, prefEnd.heading);
  const tailwind = -headwind;
  // A small dead-band stops "pure crosswind" days flipping on rounding noise.
  const limit = Math.max(airport.tailwindLimitKt, 0.5);
  if (tailwind > limit) {
    return { direction: other, tailwindOnPreferred: tailwind, reason: 'tailwind' };
  }
  return { direction: preferred, tailwindOnPreferred: tailwind, reason: tailwind > 0 ? 'preference' : 'into-wind' };
}

/** Is the airport open at `date`? Returns {open, phase, label}. */
export function airportStatus(code, date) {
  const rule = OPERATING_HOURS[code];
  const p = londonParts(date);
  const t = p.minutesOfDay;

  if (rule.type === 'always') return { open: true, phase: 'open', label: 'Open 24 hours' };

  if (rule.type === 'heathrow') {
    if (t >= hhmmToMinutes('23:30') || t < hhmmToMinutes('04:30')) {
      return { open: false, phase: 'night', label: 'Night quiet period (no scheduled movements 23:30–04:30)' };
    }
    if (t < hhmmToMinutes('06:00')) {
      return { open: true, phase: 'early', label: 'Early-morning arrivals only (04:30–06:00)' };
    }
    return { open: true, phase: 'open', label: 'Scheduled operations 06:00–23:30' };
  }

  const windows = rule.windows.filter(w => w.days.includes(p.weekday));
  for (const w of windows) {
    if (t >= hhmmToMinutes(w.open) && t < hhmmToMinutes(w.close)) {
      return { open: true, phase: 'open', label: `Open today ${w.open}–${w.close}` };
    }
  }
  const today = windows[0];
  const label = today ? `Closed (open today ${today.open}–${today.close})` : 'Closed today';
  return { open: false, phase: 'closed', label };
}

/**
 * Heathrow westerly alternation for the London date of `date`.
 * Weeks start at 06:00 on Monday; the night period before 06:00 shows the
 * pattern that will apply from 06:00 that morning.
 */
export function heathrowAlternation(date) {
  const p = londonParts(date);
  const { referenceMonday, referenceAmLanding } = HEATHROW_ALTERNATION;
  const days = daysBetweenYmd(referenceMonday, p.ymd);
  const weekIndex = Math.floor(days / 7);
  const isReferenceWeek = ((weekIndex % 2) + 2) % 2 === 0;
  const other = referenceAmLanding === '27L' ? '27R' : '27L';
  const amLanding = isReferenceWeek ? referenceAmLanding : other;
  const pmLanding = amLanding === '27L' ? '27R' : '27L';
  const swap = r => (r === '27L' ? '27R' : '27L');

  let period;
  if (p.minutesOfDay < hhmmToMinutes(HEATHROW_ALTERNATION.weekStart)) period = 'night';
  else if (p.minutesOfDay < hhmmToMinutes(HEATHROW_ALTERNATION.dailySwitch)) period = 'am';
  else period = 'pm';

  const activeLanding = period === 'pm' ? pmLanding : amLanding;
  return {
    weekCommencing: addDaysYmd(referenceMonday, weekIndex * 7),
    amLanding, amDeparture: swap(amLanding),
    pmLanding, pmDeparture: swap(pmLanding),
    period,
    activeLanding,
    activeDeparture: swap(activeLanding),
  };
}

/**
 * Full operating picture for one airport.
 * @returns {{code, status, direction, choice, arrivals: string[], departures: string[],
 *   standby: string|null, alternation?: object, wind: object, components: object|null}}
 */
export function computeAirportOps(code, date, wind) {
  const airport = AIRPORTS[code];
  const status = airportStatus(code, date);
  const choice = chooseDirection(code, wind);
  const direction = choice.direction;
  const main = mainRunway(airport);
  const result = {
    code, status, direction, choice, wind,
    arrivals: [], departures: [], standby: null, components: null,
  };

  if (code === 'LHR') {
    const alt = heathrowAlternation(date);
    result.alternation = alt;
    if (direction === 'westerly') {
      result.arrivals = [alt.activeLanding];
      result.departures = [alt.activeDeparture];
    } else {
      // Easterly: arrivals on the northern runway (09L), departures on the southern (09R).
      result.arrivals = ['09L'];
      result.departures = ['09R'];
    }
    if (status.phase === 'early') result.departures = [];
  } else {
    const end = endFor(main, direction);
    result.arrivals = [end.id];
    result.departures = [end.id];
    const standby = airport.runways.find(r => r.standby);
    if (standby) result.standby = endFor(standby, direction).id;
  }

  if (!status.open) {
    result.arrivals = [];
    result.departures = [];
  }

  const refEnd = findRunwayEnd(code, result.arrivals[0] || endFor(main, direction).id);
  if (wind.direction != null && wind.speed > 0) {
    result.components = windComponents(wind.direction, wind.speed, refEnd.end.heading);
  }
  return result;
}

/** Whether a spotting location suits the current configuration. */
export function isSpotActive(spot, ops) {
  return spot.activeWhen.some(({ runway, use }) => {
    const arr = ops.arrivals.includes(runway);
    const dep = ops.departures.includes(runway);
    if (use === 'arrivals') return arr;
    if (use === 'departures') return dep;
    return arr || dep;
  });
}

export function cardinal(deg) {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return dirs[Math.round(norm360(deg) / 22.5) % 16];
}

/**
 * Replace the wind-based prediction with what live traffic shows, when it is clear.
 * Needs at least `minArrivals` aircraft lined up on one runway end. The original
 * prediction is kept in `predicted` so the UI can show both.
 */
export function applyObserved(code, ops, inference, { minArrivals = 2 } = {}) {
  const withTraffic = { ...ops, traffic: inference };
  if (!inference || !ops.status.open) return withTraffic;
  const arrEnd = inference.bestArrival;
  if (!arrEnd || inference.arrivals[arrEnd] < minArrivals) return withTraffic;
  if (ops.arrivals.includes(arrEnd)) return { ...withTraffic, confirmed: true };

  const found = findRunwayEnd(code, arrEnd);
  const direction = found.end.direction;
  let departures;
  const depEnd = inference.bestDeparture && findRunwayEnd(code, inference.bestDeparture);
  if (depEnd && depEnd.end.direction === direction) departures = [inference.bestDeparture];
  else if (code === 'LHR') departures = direction === 'easterly' ? ['09R'] : [arrEnd === '27L' ? '27R' : '27L'];
  else departures = [arrEnd];
  if (ops.status.phase === 'early') departures = [];

  let standby = ops.standby;
  const standbyRw = AIRPORTS[code].runways.find(r => r.standby);
  if (standbyRw) standby = Object.keys(standbyRw.ends).find(k => standbyRw.ends[k].direction === direction);

  const wind = ops.wind;
  return {
    ...withTraffic,
    direction,
    arrivals: [arrEnd],
    departures,
    standby,
    observed: true,
    predicted: { direction: ops.direction, arrivals: ops.arrivals, departures: ops.departures },
    components: wind.direction != null && wind.speed > 0 ? windComponents(wind.direction, wind.speed, found.end.heading) : null,
  };
}
