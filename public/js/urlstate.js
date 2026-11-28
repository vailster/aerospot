// Shareable URL state: "#/lhr?t=2026-07-01T14:00&wind=090/12".
// `t` is a London wall-clock time (simulated time); `wind` is direction/speed
// in degrees/knots (manual wind).

import { AIRPORTS } from './data.js';

export function parseHash(hash) {
  const raw = (hash || '').replace(/^#/, '') || '/';
  const [path, query = ''] = raw.split('?');
  const params = new URLSearchParams(query);

  let route;
  const seg = path.replace(/^\/+|\/+$/g, '').toUpperCase();
  if (seg === '') route = { view: 'dashboard' };
  else if (AIRPORTS[seg]) route = { view: 'airport', code: seg };
  else route = { view: 'notfound' };

  const t = params.get('t');
  const time = t && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t) ? t : null;

  let wind = null;
  const w = /^(\d{1,3})\/(\d{1,2})$/.exec(params.get('wind') || '');
  if (w) {
    const direction = Number(w[1]) % 360;
    const speed = Math.min(Number(w[2]), 60);
    wind = { direction, speed };
  }
  return { route, time, wind };
}

export function buildHash({ route, time, wind }) {
  let path = '/';
  if (route.view === 'airport') path = `/${route.code.toLowerCase()}`;
  const params = new URLSearchParams();
  if (time) params.set('t', time);
  if (wind) params.set('wind', `${String(Math.round(wind.direction)).padStart(3, '0')}/${Math.round(wind.speed)}`);
  const q = params.toString().replace(/%2F/g, '/').replace(/%3A/g, ':');
  return `#${path}${q ? `?${q}` : ''}`;
}
