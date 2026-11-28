// Airport page layout: which cards appear, in what order, in which column.
// Pure functions (plus a small storage wrapper) so the rules can be unit-tested.
//
// One layout is shared by all airport pages. Cards that an airport doesn't have
// (Alternation is Heathrow-only) keep their saved place and are simply skipped.

export const CARDS = {
  runways: 'Active Runways',
  alternation: 'Alternation & Respite',
  wind: 'Wind',
  tips: 'Good to Know',
  light: 'Light at the Spots',
  spots: 'Spotting Locations',
  diagram: 'Runway Diagram',
  map: 'Map',
};

export const DEFAULT_LAYOUT = {
  left: ['runways', 'alternation', 'wind', 'tips', 'light', 'spots'],
  right: ['diagram', 'map'],
  hidden: [],
};

const STORAGE_KEY = 'aerospot.layout.v1';
const COLUMNS = ['left', 'right'];

const clone = layout => ({ left: [...layout.left], right: [...layout.right], hidden: [...layout.hidden] });

/**
 * Make a saved layout safe to use: every known card appears exactly once,
 * unknown cards are dropped, and cards added in later versions go to their
 * default column.
 */
export function normaliseLayout(saved) {
  const out = { left: [], right: [], hidden: [] };
  const seen = new Set();
  for (const col of COLUMNS) {
    for (const id of Array.isArray(saved?.[col]) ? saved[col] : []) {
      if (id in CARDS && !seen.has(id)) { out[col].push(id); seen.add(id); }
    }
  }
  for (const col of COLUMNS) {
    for (const id of DEFAULT_LAYOUT[col]) if (!seen.has(id)) { out[col].push(id); seen.add(id); }
  }
  out.hidden = [...new Set((Array.isArray(saved?.hidden) ? saved.hidden : []).filter(id => id in CARDS))];
  return out;
}

export function columnOf(layout, id) {
  return COLUMNS.find(col => layout[col].includes(id));
}

/**
 * Move a card up (-1) or down (+1) past the next card that is actually shown
 * on this page. `shown` lists the cards present and not hidden.
 */
export function moveCard(layout, id, delta, shown) {
  const out = clone(layout);
  const col = columnOf(out, id);
  if (!col) return out;
  const list = out[col];
  const from = list.indexOf(id);
  let to = from + delta;
  while (to >= 0 && to < list.length && !shown.includes(list[to])) to += delta;
  if (to < 0 || to >= list.length) return out;
  list.splice(from, 1);
  list.splice(to, 0, id);
  return out;
}

/** Move a card to the end of the other column. */
export function switchColumn(layout, id) {
  const out = clone(layout);
  const from = columnOf(out, id);
  if (!from) return out;
  const to = from === 'left' ? 'right' : 'left';
  out[from] = out[from].filter(x => x !== id);
  out[to].push(id);
  return out;
}

export function setHidden(layout, id, hidden) {
  const out = clone(layout);
  out.hidden = hidden ? [...new Set([...out.hidden, id])] : out.hidden.filter(x => x !== id);
  return out;
}

/**
 * Rebuild one column's order after a drag. `visibleOrder` is the new order of
 * the cards on screen in that column, and `shown` lists every card on screen in
 * either column. Cards not on screen (hidden, or not on this airport) keep their
 * position relative to the card before them.
 */
export function applyDragOrder(layout, col, visibleOrder, shown) {
  const out = clone(layout);
  for (const c of COLUMNS) out[c] = out[c].filter(id => !visibleOrder.includes(id));
  const old = layout[col];
  const offscreen = old.filter(id => !shown.includes(id));
  const result = [...visibleOrder];
  for (const id of offscreen) {
    let anchor = null;
    for (let i = old.indexOf(id) - 1; i >= 0; i--) {
      if (result.includes(old[i])) { anchor = old[i]; break; }
    }
    result.splice(anchor ? result.indexOf(anchor) + 1 : 0, 0, id);
  }
  out[col] = result;
  return normaliseLayout(out);
}

export function isDefault(layout) {
  return JSON.stringify(normaliseLayout(layout)) === JSON.stringify(normaliseLayout(DEFAULT_LAYOUT));
}

// Storage can be unavailable (private browsing, blocked site data); the page
// then simply uses the default layout.
export function loadLayout(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    return normaliseLayout(raw ? JSON.parse(raw) : DEFAULT_LAYOUT);
  } catch {
    return normaliseLayout(DEFAULT_LAYOUT);
  }
}

export function saveLayout(layout, storage = globalThis.localStorage) {
  try {
    if (isDefault(layout)) storage?.removeItem(STORAGE_KEY);
    else storage?.setItem(STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // Not saved; the layout still applies for this visit.
  }
}
