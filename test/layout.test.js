import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_LAYOUT, normaliseLayout, moveCard, switchColumn, setHidden, applyDragOrder,
  loadLayout, saveLayout, isDefault,
} from '../public/js/layout.js';

const base = () => normaliseLayout(DEFAULT_LAYOUT);
const ALL = [...DEFAULT_LAYOUT.left, ...DEFAULT_LAYOUT.right];
const noAlt = ALL.filter(id => id !== 'alternation');

test('normalise fills in missing cards and drops unknown or duplicate ones', () => {
  const l = normaliseLayout({ left: ['spots', 'bogus', 'spots'], right: ['map'], hidden: ['wind', 'nope'] });
  assert.deepEqual(l.left, ['spots', 'runways', 'alternation', 'wind', 'tips', 'light']);
  assert.deepEqual(l.right, ['map', 'diagram']);
  assert.deepEqual(l.hidden, ['wind']);
  assert.deepEqual(normaliseLayout(null), base());
  assert.deepEqual(normaliseLayout('garbage'), base());
});

test('moving up and down, skipping cards not shown on this airport', () => {
  let l = moveCard(base(), 'wind', -1, ALL);
  assert.deepEqual(l.left.slice(0, 3), ['runways', 'wind', 'alternation']);
  // At Gatwick there is no Alternation card, so Wind jumps straight above Runways.
  l = moveCard(base(), 'wind', -1, noAlt);
  assert.deepEqual(l.left.slice(0, 3), ['wind', 'runways', 'alternation']);
  // Already at the top / bottom: no change.
  assert.deepEqual(moveCard(base(), 'runways', -1, ALL), base());
  assert.deepEqual(moveCard(base(), 'map', 1, ALL), base());
});

test('switching columns and hiding', () => {
  let l = switchColumn(base(), 'light');
  assert.ok(!l.left.includes('light'));
  assert.deepEqual(l.right, ['diagram', 'map', 'light']);
  l = setHidden(l, 'tips', true);
  assert.deepEqual(l.hidden, ['tips']);
  assert.deepEqual(setHidden(l, 'tips', false).hidden, []);
});

test('drag within a column keeps off-screen cards in place', () => {
  // On a non-Heathrow page the user drags Spots to the top of the left column.
  const visible = ['spots', 'runways', 'wind', 'tips', 'light'];
  const l = applyDragOrder(base(), 'left', visible, noAlt);
  assert.deepEqual(l.left, ['spots', 'runways', 'alternation', 'wind', 'tips', 'light']);
});

test('drag across columns moves the card out of its old column', () => {
  const shown = ALL;
  let l = applyDragOrder(base(), 'right', ['diagram', 'wind', 'map'], shown);
  l = applyDragOrder(l, 'left', ['runways', 'alternation', 'tips', 'light', 'spots'], shown);
  assert.deepEqual(l.right, ['diagram', 'wind', 'map']);
  assert.ok(!l.left.includes('wind'));
  assert.equal([...l.left, ...l.right].length, 8);
});

test('storage: saves, loads, clears on reset, and survives broken storage', () => {
  const mem = new Map();
  const storage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
  const moved = moveCard(base(), 'spots', -1, ALL);
  saveLayout(moved, storage);
  assert.deepEqual(loadLayout(storage), moved);
  saveLayout(base(), storage);
  assert.equal(mem.size, 0, 'default layout is not stored');
  assert.ok(isDefault(loadLayout(storage)));
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() {} };
  assert.deepEqual(loadLayout(broken), base());
  assert.doesNotThrow(() => saveLayout(moved, broken));
  mem.set('aerospot.layout.v1', '{not json');
  assert.deepEqual(loadLayout(storage), base());
});
