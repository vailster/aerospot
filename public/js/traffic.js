// Live ADS-B traffic: fetching, normalising, and inferring which runway is in use.

import { AIRPORTS } from './data.js';

const DEG = Math.PI / 180;

/** Project [lat, lon] to local x (east) / y (north) kilometres around an origin. */
export function toLocalKm([lat, lon], [lat0, lon0]) {
  return {
    x: (lon - lon0) * 111.32 * Math.cos(lat0 * DEG),
    y: (lat - lat0) * 110.57,
  };
}

function angleDiff(a, b) {
  return Math.abs(((a - b + 540) % 360) - 180);
}

/**
 * Position of a point relative to a runway end: `along` is distance in km in the
 * direction of travel for that end (negative = before the threshold), `cross` is
 * the perpendicular distance from the extended centreline.
 */
function relativeTo(threshold, heading, point) {
  const v = toLocalKm(point, threshold);
  const ux = Math.sin(heading * DEG);
  const uy = Math.cos(heading * DEG);
  return { along: v.x * ux + v.y * uy, cross: Math.abs(v.x * uy - v.y * ux) };
}

/**
 * Infer runway usage from aircraft positions.
 * Arrivals: low, descending traffic lined up before a threshold and flying its heading.
 * Departures: low traffic beyond the far end of a runway, flying that end's heading.
 * Standby runways are ignored because they are too close to the main runway to tell apart.
 * @param aircraft normalised list ({lat, lon, altFt, track, onGround, vertRateFpm})
 */
export function inferRunwayUse(code, aircraft) {
  const airport = AIRPORTS[code];
  const arrivals = {};
  const departures = {};
  const matched = new Map();

  for (const rw of airport.runways) {
    if (rw.standby) continue;
    const ids = Object.keys(rw.ends);
    for (const id of ids) {
      const end = rw.ends[id];
      const oppositeId = ids.find(k => k !== id);
      const opposite = rw.ends[oppositeId];
      for (const ac of aircraft) {
        if (ac.onGround || ac.altFt == null || ac.track == null) continue;
        if (angleDiff(ac.track, end.heading) > 25) continue;

        const rel = relativeTo(end.threshold, end.heading, [ac.lat, ac.lon]);
        if (ac.altFt < 4000 && rel.along < -0.2 && rel.along > -20 && rel.cross < 0.6 &&
            !(ac.vertRateFpm > 300)) {
          arrivals[id] = (arrivals[id] || 0) + 1;
          matched.set(ac.id, { use: 'arrival', runway: id });
          continue;
        }
        // Departures pass over the opposite threshold and keep going.
        const dep = relativeTo(opposite.threshold, end.heading, [ac.lat, ac.lon]);
        if (ac.altFt < 6000 && dep.along > 0.2 && dep.along < 15 && dep.cross < 1.0 &&
            !(ac.vertRateFpm < -300)) {
          departures[id] = (departures[id] || 0) + 1;
          matched.set(ac.id, { use: 'departure', runway: id });
        }
      }
    }
  }

  const best = counts => {
    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    return entries.length ? entries[0][0] : null;
  };
  return { arrivals, departures, bestArrival: best(arrivals), bestDeparture: best(departures), matched };
}

/** Normalise an adsb.lol / readsb-style aircraft record. */
export function normaliseReadsb(ac) {
  const onGround = ac.alt_baro === 'ground';
  return {
    id: ac.hex,
    callsign: (ac.flight || '').trim() || ac.r || ac.hex,
    type: ac.t || '',
    registration: ac.r || '',
    lat: ac.lat,
    lon: ac.lon,
    altFt: onGround ? 0 : (typeof ac.alt_baro === 'number' ? ac.alt_baro : null),
    track: typeof ac.track === 'number' ? ac.track : null,
    speedKt: typeof ac.gs === 'number' ? ac.gs : null,
    vertRateFpm: typeof ac.baro_rate === 'number' ? ac.baro_rate : null,
    onGround,
  };
}

/** Normalise an OpenSky state vector array. */
export function normaliseOpenSky(s) {
  return {
    id: s[0],
    callsign: (s[1] || '').trim() || s[0],
    type: '',
    registration: '',
    lat: s[6],
    lon: s[5],
    altFt: s[7] == null ? null : Math.round(s[7] * 3.28084),
    track: s[10],
    speedKt: s[9] == null ? null : Math.round(s[9] * 1.94384),
    vertRateFpm: s[11] == null ? null : Math.round(s[11] * 196.85),
    onGround: !!s[8],
  };
}

/** Fetch aircraft within ~25 nm of an airport. Tries adsb.lol, then OpenSky. */
export async function fetchTraffic(code, { signal } = {}) {
  const [lat, lon] = AIRPORTS[code].position;
  try {
    const res = await fetch(`https://api.adsb.lol/v2/point/${lat}/${lon}/25`, { signal });
    if (!res.ok) throw new Error(`adsb.lol ${res.status}`);
    const data = await res.json();
    const list = (data.ac || []).filter(a => typeof a.lat === 'number').map(normaliseReadsb);
    return { source: 'adsb.lol', aircraft: list };
  } catch (err) {
    if (signal?.aborted) throw err;
    const d = 0.4;
    const url = `https://opensky-network.org/api/states/all?lamin=${lat - d}&lomin=${lon - d * 1.6}&lamax=${lat + d}&lomax=${lon + d * 1.6}`;
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`OpenSky ${res.status}`);
    const data = await res.json();
    const list = (data.states || []).filter(s => typeof s[6] === 'number').map(normaliseOpenSky);
    return { source: 'OpenSky Network', aircraft: list };
  }
}
