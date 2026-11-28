import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeMetarWeather, parseMetarRecord } from '../public/js/weather.js';

test('METAR weather codes become plain English', () => {
  assert.equal(describeMetarWeather('-RA BR'), 'Light rain, mist');
  assert.equal(describeMetarWeather('+SHRA'), 'Heavy rain showers');
  assert.equal(describeMetarWeather('VCSH'), 'Showers nearby');
  assert.equal(describeMetarWeather('TSRA'), 'Thunderstorm rain');
  assert.equal(describeMetarWeather('', 'BKN'), 'Mostly cloudy');
  assert.equal(describeMetarWeather(null, 'CAVOK'), 'Clear');
  assert.equal(describeMetarWeather(null, null), '');
});

test('parses a METAR record, including variable wind', () => {
  const m = parseMetarRecord({ wdir: 'VRB', wspd: 3, temp: 8, wxString: '-DZ', rawOb: 'EGKB ...' });
  assert.equal(m.direction, null);
  assert.equal(m.speed, 3);
  assert.equal(m.description, 'Light drizzle');
  assert.equal(parseMetarRecord({ wdir: 160, wspd: 12 }).direction, 160);
});

test('raw METAR text drops the leading report type', () => {
  assert.equal(parseMetarRecord({ wdir: 160, wspd: 12, rawOb: 'METAR EGLL 281620Z 16012KT' }).raw, 'EGLL 281620Z 16012KT');
});
