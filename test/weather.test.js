import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeWmo } from '../public/js/weather.js';

test('WMO weather codes become plain English', () => {
  assert.equal(describeWmo(0), 'Clear');
  assert.equal(describeWmo(2), 'Partly cloudy');
  assert.equal(describeWmo(61), 'Rain');
  assert.equal(describeWmo(95), 'Thunderstorms');
});
