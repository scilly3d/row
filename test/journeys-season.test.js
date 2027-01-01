// Journeys carried on from row to row, and the season's points.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Course, COURSES } from '@scilly3d/world/src/scilly/courses.js';
import { JOURNEYS } from '@scilly3d/world/src/scilly/journeys.js';
import { courseFor, journeysTab, mapSvg, nextText, outcomeText, pick, picked, progress, setRowed } from '../src/game/journeys.js';
import { addRace, nextRace, seasonCrews, seasonPick, seasonTab, standing, startSeason, table, tableHtml } from '../src/game/season.js';
import { resolve } from '../src/race/ui.js';
import { cleanRider } from '@scilly3d/machines/src/workout/riders.js';

test('a journey carries on where it stopped, calls what is ahead, and begins again once home', () => {
  let r = cleanRider({ name: 'Sam' }); assert.equal(picked(r), null); pick(r, 'st-marys'); setRowed(r, 'st-marys', 3000); r = cleanRider(JSON.parse(JSON.stringify(r)));
  assert.equal(picked(r).id, 'st-marys'); const t = courseFor(r, 'st-marys'), c = new Course(t.course), p = progress(r, 'st-marys'); assert.equal(t.from, 3000); assert.equal(p.last, 'Woolpack'); assert.equal(p.next.name, 'Peninnis Head');
  assert.equal(t.calls.find((x) => x.s > t.from).text, 'Peninnis Head, to port.'); assert.ok(c.length - t.from > 60000); assert.match(nextText(r, 'st-marys'), /^Peninnis Head in 800 m · 3\.0 km of 13\.3 km$/);
  const a = c.at(3000), b = c.at(3000 + p.lap); assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1);
  setRowed(r, 'st-marys', p.lap + 500); assert.match(outcomeText(r, 'st-marys', 3000), /all the way! 10\.8 km/); assert.equal(progress(r, 'st-marys').rounds, 1); assert.ok(t.calls.some((x) => x.text === 'There’s the quay. That’s you round St Mary\'s!'));
  for (const j of JOURNEYS) { setRowed(r, j.id, 9000); assert.ok(!/NaN|undefined/.test(mapSvg(r, j.id))); } assert.ok(!/NaN|undefined/.test(journeysTab.html(r))); pick(r, ''); assert.equal(picked(r), null);
});

const menu = { course: 'nut-rock', year: 2026, gig: 'dolphin', level: 'fair', others: 3, sea: 'light' };
const rowed = (order) => ({ order: () => order.map((id) => ({ boat: { id } })), player: { finish: 700.04 } });
test('a season is the five races in turn against the same crews, with points for every place', () => {
  const r = cleanRider({ name: 'Sam' }), s = startSeason(r, resolve(menu), 5); assert.equal(s.others.length, 7); assert.ok(!s.others.includes('dolphin')); assert.match(standing(r), /Race 1 of 5: Nut Rock/);
  const c = seasonCrews(s, r), w = c.map((x) => x.watts); assert.equal(c.length, 7); const all = ['dolphin', ...s.others]; assert.equal(addRace(r, 'st-agnes', rowed(all)), null, 'only the next race counts');
  for (const [i, x] of COURSES.entries()) { const p = seasonPick(s, { ...menu, sea: 'calm', gig: 'bonnet' }); assert.equal(p.course, x); assert.equal(p.gig.id, 'dolphin'); assert.equal(p.sea.name, 'Flat calm'); addRace(r, x.id, rowed(i === 1 ? [all[1], all[0], ...all.slice(2)] : all)); }
  seasonCrews({ ...s, races: [1] }, r).forEach((x, i) => assert.ok(Math.abs(x.watts / w[i] - 1) < 0.07, 'as strong all season, or nearly'));
  const t = table(s); assert.deepEqual(t[0], { id: 'dolphin', points: 39, wins: 4, place: 1 }); assert.equal(t[1].points, 36); assert.equal(nextRace(s), null); assert.match(standing(r), /1st of 8, with 39 points\. Champions!/);
  assert.equal(r.app.seasons.length, 1); assert.equal(startSeason(r, resolve(menu), 6).n, 2); assert.match(seasonTab.html(r), /Season 1/); assert.ok(!/undefined|NaN/.test(seasonTab.html(r) + tableHtml(s)));
  const tie = { ...s, races: [{ course: 'nut-rock', order: ['dolphin', ...s.others] }, { course: 'st-agnes', order: [s.others[0], 'dolphin', ...s.others.slice(1)] }] }; assert.deepEqual(table(tie).slice(0, 2).map((x) => x.place), [1, 1]);
});

test('under 14 there are no points: rowing all five is what counts', () => {
  const r = cleanRider({ name: 'Kit', age: 11 }), s = startSeason(r, resolve(menu), 5); addRace(r, 'nut-rock', rowed([...s.others, 'dolphin']));
  assert.match(standing(r), /^1 of 5 races rowed/); assert.ok(!/points|8th/.test(standing(r) + seasonTab.html(r) + tableHtml(s, { young: true })));
});
