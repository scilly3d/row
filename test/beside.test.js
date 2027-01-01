// The gigs that row apart from a race: your own best again, and one that holds a pace.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Course, courseById } from '@scilly3d/world/src/scilly/courses.js';
import { createHull } from '@scilly3d/world/src/sea/hull.js';
import { GIGS } from '@scilly3d/world/src/boats/gigs/index.js';
import { Race } from '../src/race/race.js';
import { GhostCrew, PaceCrew, bestOf, wattsFor } from '../src/race/ghost.js';
import { besideText } from '../src/race/ui.js';
import { Keeper, outcome } from '../src/game/keeper.js';
import { Log } from '@scilly3d/machines/src/workout/log.js';
import { Workout } from '@scilly3d/machines/src/workout/engine.js';
import { cleanRider } from '@scilly3d/machines/src/workout/riders.js';

const flat = { sample: (x, z, t, o = {}) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, vx: 0, vy: 0, vz: 0, depth: 20 }) }, boat = GIGS.find((g) => g.id === 'dolphin');
const entry = (machine, o = {}) => ({ boat, machine, hull: createHull({ ...boat.dims, mass: 950 }), ...o });
const row = (race, seconds) => { for (let i = 0; i < seconds * 60; i++) { race.update(1 / 60); if (!race.paused) race.player.machine.update(1 / 60); race.step(1 / 120, i / 60); race.step(1 / 120, i / 60); } };
const steady = (watts, n = 600, gap = 2.5) => Array.from({ length: n }, (_, i) => [i * gap, watts]);

test('your best row again goes as it went: the same strokes take the same gig as far', () => {
  const race = new Race({ course: new Course(courseById('nut-rock')), sea: flat, entries: [entry(new PaceCrew(200, 24), { player: true }), entry(new GhostCrew(steady(200)), { apart: true })] });
  race.start(); row(race, 9); race.player.machine.go(); row(race, 100); const [a, b] = race.boats;
  assert.ok(a.s > 200); assert.ok(Math.abs(a.s - b.s) < 4, `${a.s} and ${b.s}`); assert.equal(a.clash, 0); assert.equal(race.order().length, 1); assert.match(besideText(race), /level/);
  race.paused = true; const { time } = race, at = a.s; row(race, 5); assert.equal(race.time, time); assert.ok(Math.abs(race.course.project(a.hull.position.x, a.hull.position.z, at).s - at) < 30, 'she drifts to a stop');
});

test('a ghost keeps on at its average once its strokes run out, and begins again after a slow frame', () => {
  const g = new GhostCrew([[0, 100], [2, 200], [4, 300]]); g.go(); const pulled = new Set(); for (let i = 0; i < 200; i++) { g.update(0.05); pulled.add(`${g.driveStart.toFixed(1)}:${g.power}`); }
  assert.ok(pulled.size >= 5); assert.equal(g.power, 200); const h = new GhostCrew(steady(150)); h.go(); h.update(11); assert.ok(h.driveStart > 10.9 && h.i === 5);
});

test('the pace gig holds her watts, and keeps you company in the rests', () => {
  assert.ok(Math.abs(wattsFor(120) - 202.5) < 0.1); let rest = null; const you = { driveStart: 5, power: 60, strokeRate: 18 }, p = new PaceCrew(200, 24, () => rest);
  p.go(); p.update(0.1); assert.equal(p.power, 200); rest = you; p.update(3); assert.equal(p.power, 60); assert.equal(p.strokeRate, 18);
});

test('which row is raced again: the quickest over a course, the strongest whole one of a session', () => {
  const e = (id, o) => ({ id, real: true, complete: true, watts: 100, metres: 1, time: 1, day: '2027-01-01', ...o }), l = [e('a', { session: 'steady-20', watts: 150 }), e('b', { session: 'steady-20', watts: 170 }), e('c', { session: 'steady-20', watts: 190, complete: false }), e('d', { session: 'race-nut-rock', course: { id: 'nut-rock', name: 'Nut Rock race', time: 700 } }), e('f', { session: 'race-nut-rock', course: { id: 'nut-rock', name: 'Nut Rock race' } })];
  assert.equal(bestOf(l, 'steady-20').id, 'b'); assert.equal(bestOf(l, 'race-nut-rock').id, 'd'); assert.equal(bestOf(l, 'race-st-agnes'), null);
});

test('a row is kept at its end, and what was cut short can be kept or gone on with', async () => {
  const log = new Log(null), machineLog = { power: 'measured', name: 'PM5' }, k = new Keeper({ log, machineLog }), rider = cleanRider({ id: 'a', steadyWatts: 100 }), w = new Workout([{ kind: 'free', label: 'Row' }], { steadyWatts: 100 });
  k.begin(w, { rider, session: { id: 'just-row' }, name: 'Just row', kind: 'session' }); for (let i = 0; i < 90; i++) { w.update(1, 120); k.update(1, { heartRate: 130 }, 22); }
  const now = await log.now(); assert.ok(now.workout.time > 60); assert.equal(await k.left(), undefined, 'another tab may still be rowing it'); await log.setNow({ ...now, at: Date.now() - 20000 });
  const left = await k.left(); assert.equal(left.about.name, 'Just row'); const kept = await k.keep(left); assert.equal(kept.complete, false); assert.equal(await log.now(), undefined);
  const end = await k.end(true); assert.equal(end.entries.length, 2); assert.equal(end.entry.hr, 130); assert.ok(Array.isArray(outcome({ rider, ...end, workout: w, session: { blocks: w.blocks }, raced: false })));
});
