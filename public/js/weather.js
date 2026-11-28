// Weather sources.
// Live: METAR reports from each airport (aviationweather.gov, via /api/metar), falling back to
// Open-Meteo model data. Simulated time: Open-Meteo hourly forecast / archive.
// Each airport gets its own wind rather than a single London-wide value.

import { AIRPORTS, AIRPORT_ORDER } from './data.js';

const LATS = AIRPORT_ORDER.map(c => AIRPORTS[c].position[0]).join(',');
const LONS = AIRPORT_ORDER.map(c => AIRPORTS[c].position[1]).join(',');
const COMMON = `latitude=${LATS}&longitude=${LONS}&wind_speed_unit=kn&timezone=Europe%2FLondon`;

export function describeWmo(code) {
  if (code === 0) return 'Clear';
  if (code === 1) return 'Mainly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Showers';
  if (code === 85 || code === 86) return 'Snow showers';
  if (code >= 95) return 'Thunderstorms';
  return 'Cloudy';
}

const WX = {
  TS: 'thunderstorm', SH: 'showers', FZ: 'freezing', DZ: 'drizzle', RA: 'rain', SN: 'snow',
  SG: 'snow grains', PL: 'ice pellets', GR: 'hail', GS: 'small hail', BR: 'mist', FG: 'fog',
  HZ: 'haze', FU: 'smoke', DU: 'dust', SA: 'sand', SQ: 'squalls', VC: 'nearby', BC: 'patches of', MI: 'shallow',
};
const COVER = { SKC: 'Clear', CLR: 'Clear', CAVOK: 'Clear', NSC: 'Clear', NCD: 'Clear', FEW: 'A few clouds', SCT: 'Partly cloudy', BKN: 'Mostly cloudy', OVC: 'Overcast', OVX: 'Sky obscured' };

/** Plain-English weather from METAR codes, e.g. "-RA BR" -> "Light rain, mist". */
export function describeMetarWeather(wxString, cover) {
  if (wxString) {
    const phrases = wxString.trim().split(/\s+/).map(group => {
      const m = /^([+-]?)(VC)?([A-Z]*)$/.exec(group);
      if (!m) return null;
      const codes = (m[3].match(/.{2}/g) || []).map(c => WX[c]).filter(Boolean);
      if (!codes.length) return null;
      const intensity = m[1] === '-' ? 'light ' : m[1] === '+' ? 'heavy ' : '';
      // "SHRA" reads better as "rain showers".
      if (codes[0] === 'showers' && codes.length > 1) codes.push(codes.shift());
      return `${intensity}${codes.join(' ')}${m[2] ? ' nearby' : ''}`;
    }).filter(Boolean);
    if (phrases.length) {
      const text = phrases.join(', ');
      return text[0].toUpperCase() + text.slice(1);
    }
  }
  return COVER[cover] || '';
}

/** Parse one aviationweather.gov JSON METAR record. */
export function parseMetarRecord(m) {
  const variable = m.wdir === 'VRB' || m.wdir == null;
  return {
    direction: variable ? null : Number(m.wdir),
    speed: Number(m.wspd) || 0,
    gust: m.wgst ? Number(m.wgst) : null,
    temp: m.temp ?? null,
    description: describeMetarWeather(m.wxString, m.cover),
    raw: (m.rawOb || '').replace(/^(METAR|SPECI)\s+/, ''),
    observed: m.obsTime ? new Date(m.obsTime * 1000) : null,
    source: 'METAR',
  };
}

async function getJson(url, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return res.json();
}

/** Live winds for every airport: METAR where available, Open-Meteo otherwise. */
export async function fetchLiveWeather({ signal } = {}) {
  const out = {};
  try {
    // aviationweather.gov doesn't allow browser requests, so go through the site's proxy.
    const metars = await getJson(new URL('/api/metar', location.origin).href, signal);
    for (const m of metars) {
      const code = AIRPORT_ORDER.find(c => AIRPORTS[c].icao === m.icaoId);
      if (code && !out[code]) out[code] = parseMetarRecord(m);
    }
  } catch (err) {
    if (signal?.aborted) throw err;
    console.warn('METAR unavailable, using model weather', err);
  }

  const missing = AIRPORT_ORDER.filter(c => !out[c]);
  // Model weather adds a sky description even when METAR gave the wind.
  try {
    const data = await getJson(
      `https://api.open-meteo.com/v1/forecast?${COMMON}&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m`,
      signal,
    );
    const list = Array.isArray(data) ? data : [data];
    AIRPORT_ORDER.forEach((code, i) => {
      const cur = list[i]?.current;
      if (!cur) return;
      const sky = describeWmo(cur.weather_code);
      if (missing.includes(code)) {
        out[code] = {
          direction: Math.round(cur.wind_direction_10m),
          speed: Math.round(cur.wind_speed_10m),
          gust: cur.wind_gusts_10m ? Math.round(cur.wind_gusts_10m) : null,
          temp: cur.temperature_2m,
          description: sky,
          raw: '',
          observed: null,
          source: 'Open-Meteo',
        };
      } else {
        out[code].sky = sky;
      }
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    if (missing.length) throw err;
  }
  return out;
}

/**
 * Hourly winds for every airport on a London calendar date ("YYYY-MM-DD").
 * Returns { [code]: { [hour]: weather } }.
 */
export async function fetchHourlyWeather(ymd, { signal } = {}) {
  const q = `${COMMON}&start_date=${ymd}&end_date=${ymd}&hourly=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m`;
  let data;
  try {
    data = await getJson(`https://api.open-meteo.com/v1/forecast?${q}`, signal);
  } catch (err) {
    if (signal?.aborted) throw err;
    data = await getJson(`https://archive-api.open-meteo.com/v1/archive?${q}`, signal);
  }
  const list = Array.isArray(data) ? data : [data];
  const out = {};
  AIRPORT_ORDER.forEach((code, i) => {
    const h = list[i]?.hourly;
    if (!h?.time?.length) return;
    const byHour = {};
    h.time.forEach((t, idx) => {
      // Times are London local ("YYYY-MM-DDTHH:00"), so DST days index correctly.
      const hour = Number(t.slice(11, 13));
      if (h.wind_speed_10m[idx] == null) return;
      byHour[hour] = {
        direction: Math.round(h.wind_direction_10m[idx]),
        speed: Math.round(h.wind_speed_10m[idx]),
        gust: null,
        temp: h.temperature_2m[idx],
        description: describeWmo(h.weather_code[idx]),
        raw: '',
        observed: null,
        source: 'Open-Meteo (hourly)',
      };
    });
    out[code] = byHour;
  });
  if (!Object.keys(out).length) throw new Error('No hourly data returned');
  return out;
}
