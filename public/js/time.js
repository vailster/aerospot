// Europe/London time helpers.
// All operational rules are defined in UK local time, so every calculation goes
// through these helpers rather than the browser's own timezone.

export const LONDON_TZ = 'Europe/London';

const partsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: LONDON_TZ,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  weekday: 'short', hourCycle: 'h23',
});

const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Wall-clock parts of `date` in London. */
export function londonParts(date) {
  const out = {};
  for (const p of partsFormatter.formatToParts(date)) out[p.type] = p.value;
  const hour = Number(out.hour);
  const minute = Number(out.minute);
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour,
    minute,
    second: Number(out.second),
    weekday: WEEKDAYS[out.weekday],
    minutesOfDay: hour * 60 + minute,
    ymd: `${out.year}-${out.month}-${out.day}`,
  };
}

/** London's offset from UTC at `date`, in minutes (0 in winter, 60 in summer). */
export function londonOffsetMinutes(date) {
  const p = londonParts(date);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

/**
 * Convert a London wall-clock time ("YYYY-MM-DDTHH:MM", as produced by
 * <input type="datetime-local">) to the matching instant.
 */
export function londonWallTimeToDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value || '');
  if (!m) return null;
  const naive = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let guess = new Date(naive - londonOffsetMinutes(new Date(naive)) * 60000);
  const offset2 = londonOffsetMinutes(guess);
  guess = new Date(naive - offset2 * 60000);
  return guess;
}

/** Format an instant as a London "YYYY-MM-DDTHH:MM" string. */
export function dateToLondonInput(date) {
  const p = londonParts(date);
  return `${p.ymd}T${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

/** "HH:MM" -> minutes after midnight. */
export function hhmmToMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function formatLondonClock(date, withSeconds = true) {
  return date.toLocaleTimeString('en-GB', {
    timeZone: LONDON_TZ, hour: '2-digit', minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' } : {}), hourCycle: 'h23',
  });
}

export function formatLondonDate(date, opts = { day: 'numeric', month: 'short' }) {
  return date.toLocaleDateString('en-GB', { timeZone: LONDON_TZ, ...opts });
}

/** Whole days between two "YYYY-MM-DD" calendar dates (b - a). */
export function daysBetweenYmd(a, b) {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

/** Add `n` days to a "YYYY-MM-DD" date. */
export function addDaysYmd(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}
