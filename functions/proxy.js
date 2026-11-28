// Server-side proxy for data sources that browsers can't call directly
// (they don't send Access-Control-Allow-Origin). Only these fixed upstreams are
// reachable, so this can't be used as an open proxy.
//
// Responses carry s-maxage so Firebase Hosting's CDN caches them: upstream
// traffic depends on time, not on the number of visitors.

// One London-wide area covers all four airports and their approaches.
const LONDON = { lat: 51.4, lon: -0.2, radiusNm: 45 };
const ICAOS = 'EGLL,EGKK,EGLC,EGKB';

const TRAFFIC_SOURCES = [
  {
    name: 'adsb.fi',
    url: `https://opendata.adsb.fi/api/v2/lat/${LONDON.lat}/lon/${LONDON.lon}/dist/${LONDON.radiusNm}`,
    list: data => data.aircraft,
  },
  {
    name: 'adsb.lol',
    url: `https://api.adsb.lol/v2/point/${LONDON.lat}/${LONDON.lon}/${LONDON.radiusNm}`,
    list: data => data.ac,
  },
];
const METAR_URL = `https://aviationweather.gov/api/data/metar?ids=${ICAOS}&format=json`;

export const TTL = { traffic: 15, metar: 300, error: 5 };

// Fields the site uses; everything else is dropped to keep responses small.
const KEEP = ['hex', 'flight', 'r', 't', 'lat', 'lon', 'alt_baro', 'track', 'gs', 'baro_rate'];

export function trimAircraft(list) {
  return (list || [])
    .filter(a => typeof a.lat === 'number' && typeof a.lon === 'number')
    .map(a => Object.fromEntries(KEEP.filter(k => a[k] !== undefined).map(k => [k, a[k]])));
}

const memo = new Map(); // key -> { expires, body }

async function getJson(fetchImpl, url) {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${new URL(url).host} responded ${res.status}`);
  return res.json();
}

async function cached(key, ttl, now, load) {
  const hit = memo.get(key);
  if (hit && hit.expires > now) return hit.body;
  const body = await load();
  memo.set(key, { expires: now + ttl * 1000, body });
  return body;
}

export function clearCache() {
  memo.clear();
}

/**
 * Handle an /api request.
 * @returns {{ status: number, headers: object, body: object }}
 */
export async function handleApi(path, { fetchImpl = fetch, now = Date.now() } = {}) {
  const route = path.replace(/^\/api/, '').replace(/\/+$/, '');
  const ok = (body, ttl) => ({
    status: 200,
    headers: { 'Cache-Control': `public, max-age=${Math.min(ttl, 60)}, s-maxage=${ttl}` },
    body,
  });
  const fail = message => ({
    status: 502,
    headers: { 'Cache-Control': `public, max-age=${TTL.error}, s-maxage=${TTL.error}` },
    body: { error: message },
  });

  if (route === '/traffic') {
    try {
      const body = await cached('traffic', TTL.traffic, now, async () => {
        const errors = [];
        for (const src of TRAFFIC_SOURCES) {
          try {
            const data = await getJson(fetchImpl, src.url);
            return { source: src.name, updated: new Date(now).toISOString(), aircraft: trimAircraft(src.list(data)) };
          } catch (err) {
            errors.push(err.message);
          }
        }
        throw new Error(errors.join('; '));
      });
      return ok(body, TTL.traffic);
    } catch (err) {
      return fail(`Traffic sources unavailable (${err.message})`);
    }
  }

  if (route === '/metar') {
    try {
      const body = await cached('metar', TTL.metar, now, () => getJson(fetchImpl, METAR_URL));
      return ok(body, TTL.metar);
    } catch (err) {
      return fail(`METAR unavailable (${err.message})`);
    }
  }

  return { status: 404, headers: { 'Cache-Control': 'public, max-age=300' }, body: { error: 'Not found' } };
}
