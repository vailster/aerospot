// Sun position and sun times, for photography lighting.
// Formulas follow the widely used SunCalc implementation (based on
// https://aa.quae.nl/en/reken/zonpositie.html), accurate to well under a degree.

const RAD = Math.PI / 180;
const DAY_MS = 86400000;
const J1970 = 2440588;
const J2000 = 2451545;
const E = RAD * 23.4397; // obliquity of the Earth

const toJulian = date => date.getTime() / DAY_MS - 0.5 + J1970;
const fromJulian = j => new Date((j + 0.5 - J1970) * DAY_MS);
const toDays = date => toJulian(date) - J2000;

const declination = l => Math.asin(Math.sin(E) * Math.sin(l));
const rightAscension = l => Math.atan2(Math.sin(l) * Math.cos(E), Math.cos(l));
const siderealTime = (d, lw) => RAD * (280.16 + 360.9856235 * d) - lw;
const solarMeanAnomaly = d => RAD * (357.5291 + 0.98560028 * d);

function eclipticLongitude(M) {
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const P = RAD * 102.9372;
  return M + C + P + Math.PI;
}

/** Sun azimuth (compass degrees, 0 = north) and elevation (degrees) at a place. */
export function sunPosition(date, lat, lon) {
  const lw = RAD * -lon;
  const phi = RAD * lat;
  const d = toDays(date);
  const L = eclipticLongitude(solarMeanAnomaly(d));
  const dec = declination(L);
  const H = siderealTime(d, lw) - rightAscension(L);
  const elevation = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  const azFromSouth = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
  return {
    azimuth: ((azFromSouth / RAD + 180) % 360 + 360) % 360,
    elevation: elevation / RAD,
  };
}

const J0 = 0.0009;
const julianCycle = (d, lw) => Math.round(d - J0 - lw / (2 * Math.PI));
const approxTransit = (Ht, lw, n) => J0 + (Ht + lw) / (2 * Math.PI) + n;
const solarTransitJ = (ds, M, L) => J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
const hourAngle = (h, phi, d) => Math.acos((Math.sin(h) - Math.sin(phi) * Math.sin(d)) / (Math.cos(phi) * Math.cos(d)));

/**
 * Sun times for the day containing `date` (pass a time near local noon).
 * Returns sunrise, sunset, solarNoon, and golden-hour boundaries
 * (goldenMorningEnd / goldenEveningStart, when the sun is 6° up).
 */
export function sunTimes(date, lat, lon) {
  const lw = RAD * -lon;
  const phi = RAD * lat;
  const d = toDays(date);
  const n = julianCycle(d, lw);
  const ds = approxTransit(0, lw, n);
  const M = solarMeanAnomaly(ds);
  const L = eclipticLongitude(M);
  const dec = declination(L);
  const Jnoon = solarTransitJ(ds, M, L);

  const pair = angle => {
    const w = hourAngle(angle * RAD, phi, dec);
    if (Number.isNaN(w)) return [null, null];
    const Jset = solarTransitJ(approxTransit(w, lw, n), M, L);
    const Jrise = Jnoon - (Jset - Jnoon);
    return [fromJulian(Jrise), fromJulian(Jset)];
  };

  const [sunrise, sunset] = pair(-0.833);
  const [goldenMorningEnd, goldenEveningStart] = pair(6);
  return { solarNoon: fromJulian(Jnoon), sunrise, sunset, goldenMorningEnd, goldenEveningStart };
}

/**
 * How a subject is lit when you face `viewBearing` with the sun at `sun`.
 * @returns {{key: string, label: string}}
 */
export function lightingFor(viewBearing, sun) {
  if (sun.elevation < -6) return { key: 'dark', label: 'Dark' };
  if (sun.elevation < 0) return { key: 'twilight', label: 'Twilight' };
  const diff = Math.abs(((sun.azimuth - viewBearing + 540) % 360) - 180);
  const golden = sun.elevation < 6;
  let key, label;
  if (diff >= 120) { key = 'front'; label = 'Front-lit (sun behind you)'; }
  else if (diff >= 60) { key = 'side'; label = 'Side-lit'; }
  else { key = 'back'; label = 'Backlit (shooting into the sun)'; }
  if (golden) label += ' · golden hour';
  return { key, label, golden };
}

/**
 * How a spot is lit through the day.
 * @param noon  a Date near local noon on the day in question
 * @returns {{ sunrise, sunset, segments: {start, end, key}[], best: {start, end}[] }}
 *   `segments` cover sunrise→sunset with key 'front' | 'side' | 'back';
 *   `best` lists front-lit periods of at least 15 minutes.
 */
export function lightingTimeline([lat, lon], viewBearing, noon, stepMinutes = 5) {
  const { sunrise, sunset } = sunTimes(noon, lat, lon);
  if (!sunrise || !sunset) return { sunrise, sunset, segments: [], best: [] };
  const segments = [];
  const step = stepMinutes * 60000;
  for (let t = sunrise.getTime(); t < sunset.getTime(); t += step) {
    const at = new Date(Math.min(t + step / 2, sunset.getTime()));
    const pos = sunPosition(at, lat, lon);
    const key = lightingFor(viewBearing, { ...pos, elevation: Math.max(pos.elevation, 0.1) }).key;
    const end = new Date(Math.min(t + step, sunset.getTime()));
    const last = segments[segments.length - 1];
    if (last && last.key === key) last.end = end;
    else segments.push({ start: new Date(t), end, key });
  }
  const best = segments
    .filter(s => s.key === 'front' && s.end - s.start >= 15 * 60000)
    .map(({ start, end }) => ({ start, end }));
  return { sunrise, sunset, segments, best };
}
