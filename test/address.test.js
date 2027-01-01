import test from 'node:test';
import assert from 'node:assert/strict';
import { conditionsFor } from '@scilly3d/world/src/sea/when.js';
import { CONDITIONS } from '@scilly3d/world/src/sea/conditions.js';
import { resolve } from '../src/race/ui.js';

test('the tide of one moment can be had again from an address', () => {
  const now = new Date('2026-12-29T18:52Z'), then = conditionsFor(CONDITIONS.fresh, { year: new Date().getFullYear(), now }), c = resolve({ course: 'nut-rock', year: 2026, sea: 'fresh', tide: then.moment }).sea; // the sun is that of this year's race day, whichever year it is
  assert.equal(then.moment, '2026-12-29T18:50');
  assert.deepEqual([c.tide, c.date, c.time], [then.tide, then.date, then.time]);
});
