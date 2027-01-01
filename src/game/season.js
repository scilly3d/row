// A racing season: the five courses in order against the same crews, each as strong all season give or take a day, with points for every place. The points are this game's own, as no source gave the islands' own.
// Under 14 there are no points: a season is finished by rowing all five, wherever you come in.
import { COURSES, courseById } from '@scilly3d/world/src/scilly/courses.js';
import { fieldWatts, levelById, matchUp, seeded } from '../race/field.js';
import { fleetIn, ordinal, resolve, trainingIn } from '../race/ui.js';
import { isYoung } from '@scilly3d/machines/src/workout/sessions.js';

const AGAINST = 7, DAY = 0.03; // crews against you; and how much a crew's strength changes from race to race. Chosen
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Kept with the rider, as rider.app.season: { n, seed, year, gig, level, others: [gig ids], races: [{ course, order: [gig ids], time }] }, and the ones finished, as rider.app.seasons: [{ n, year, gig, level, place, points, of }].
export const seasonOf = (rider) => rider.app?.season ?? null;
// pick: what the race menu resolves to.
export function startSeason(rider, pick, seed = Math.floor(Math.random() * 1e6)) {
  const rnd = seeded(seed), others = pick.fleet.filter((b) => b !== pick.gig).map((b) => [rnd(), b.id]).sort((a, b) => a[0] - b[0]).map(([, id]) => id).slice(0, AGAINST);
  rider.app ??= {};
  return (rider.app.season = { n: (rider.app.seasons?.length ?? 0) + 1, seed, year: pick.year, gig: pick.gig.id, level: pick.level.id, others, races: [] });
}
export const nextRace = (s) => COURSES[s.races.length] ?? null;

// The menu's choice as it stands (the sea, the tide), with the season's own course, year, gig and crews in it.
export function seasonPick(season, menu) { const c = resolve({ ...menu, course: nextRace(season).id, year: season.year, gig: season.gig, level: season.level, others: season.others.length }); return { ...c, season }; }
// The crews of its next race: [{ boat, watts }].
export function seasonCrews(season, rider, trueWatts) {
  const fleet = fleetIn(season.year), m = matchUp(rider, levelById(season.level), trueWatts), base = fieldWatts(season.others.length, m.field, season.seed), rnd = seeded(season.seed + 101 * (season.races.length + 1));
  return season.others.map((id, i) => ({ boat: fleet.find((b) => b.id === id), watts: base[i] * (1 + DAY * (2 * rnd() - 1)) })).filter((c) => c.boat);
}

// race: as finished, from race.js. Only a race rowed to the end counts; one given up can be rowed again.
export function addRace(rider, course, race) {
  const s = seasonOf(rider); if (!s || nextRace(s)?.id !== course) return null;
  s.races.push({ course, order: race.order().map((b) => b.boat.id), time: Math.round(race.player.finish * 10) / 10 });
  if (nextRace(s)) return s;
  const t = table(s), me = t.find((r) => r.id === s.gig);
  (rider.app.seasons ??= []).push({ n: s.n, year: s.year, gig: s.gig, level: s.level, place: me.place, points: me.points, of: t.length });
  return s;
}

// [{ id, points, wins, place }], the first first. As many points for a win as there are gigs, and one for the last. Level on points: the one with the better best places.
export function table(s) {
  const all = [s.gig, ...s.others], rows = all.map((id) => { const at = s.races.map((r) => r.order.indexOf(id)); return { id, points: at.reduce((a, i) => a + (i < 0 ? 0 : all.length - i), 0), at: at.filter((i) => i >= 0).sort((a, b) => a - b) }; });
  const better = (a, b) => { for (let i = 0; i < a.at.length; i++) if (a.at[i] !== b.at[i]) return a.at[i] - b.at[i]; return 0; }, by = (a, b) => b.points - a.points || better(a, b);
  rows.sort(by); rows.forEach((r, i) => { r.place = i && !by(rows[i - 1], r) ? rows[i - 1].place : i + 1; });
  return rows.map(({ id, points, at, place }) => ({ id, points, wins: at.filter((i) => i === 0).length, place }));
}

const gigName = (s, id) => [...fleetIn(s.year), ...trainingIn(s.year)].find((b) => b.id === id)?.name ?? id;
export function tableHtml(s, { young = false } = {}) {
  if (young) return `<table class="list season"><tr><th>Race</th><th></th></tr>${COURSES.map((c, i) => `<tr><td>${c.name}</td><td>${s.races[i] ? 'Rowed ✓' : i === s.races.length ? 'Next' : ''}</td></tr>`).join('')}</table>`;
  const places = (id) => s.races.map((r) => `<td>${r.order.indexOf(id) + 1 || '–'}</td>`).join('');
  return `<table class="list season"><tr><th></th><th>Gig</th>${s.races.map((r) => `<th title="${courseById(r.course).name}">${courseById(r.course).name.split(' ').map((w) => w[0]).join('')}</th>`).join('')}<th>Points</th></tr>${table(s).map((r) => `<tr class="${r.id === s.gig ? 'you' : ''}"><td>${r.place}</td><td>${esc(gigName(s, r.id))}</td>${places(r.id)}<td><b>${r.points}</b></td></tr>`).join('')}</table>`;
}

// One line for the end of a race and for the menu.
export function standing(rider) {
  const s = seasonOf(rider), n = s.races.length, next = nextRace(s), me = table(s).find((r) => r.id === s.gig), all = COURSES.length;
  if (isYoung(rider.age)) return next ? `${n} of ${all} races rowed. Next: ${next.name}.` : `All ${all} races rowed. That’s a whole season. Well done!`;
  if (!n) return `Race 1 of ${all}: ${next.name}.`;
  return next ? `${ordinal(me.place)} after ${n} of ${all} races, with ${me.points} points. Next: ${next.name}.` : `Season over: ${ordinal(me.place)} of ${s.others.length + 1}, with ${me.points} points.${me.place === 1 ? ' Champions!' : ''}`;
}

// On the race menu. choice(): what the race menu resolves to. onRow(): row the next race. changed(): the rider's record is to be saved.
export function seasonCard(el, { choice, onRow, changed }) {
  let rider = null;
  const draw = () => {
    const s = seasonOf(rider), over = s && !nextRace(s), fresh = !s || over;
    el.innerHTML = `<h2>Season</h2><p class="hint">${s ? `<b>${esc(gigName(s, s.gig))}, ${s.year}, ${levelById(s.level).name.toLowerCase()}.</b> ${standing(rider)}` : `All five courses in turn against the same crews${isYoung(rider.age) ? '' : ', with points for every place'}. It uses the gig, year and crews you pick below.`}</p>
      ${s?.races.length && !isYoung(rider.age) ? `<details><summary>Table</summary>${tableHtml(s)}</details>` : ''}<div class="chips">${fresh ? '<button type="button" data-season="new">Start a season</button>' : `<button type="button" data-season="row">Row ${nextRace(s).name}</button><button type="button" data-season="drop" class="del">Give up this season</button>`}</div>`;
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-season]'); if (!b) return; const what = b.dataset.season;
    if (what === 'row') { onRow(seasonOf(rider)); return; }
    if (what === 'drop' && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Really give it up'; return; }
    if (what === 'drop') delete rider.app.season; else startSeason(rider, choice());
    changed(); draw();
  });
  return { draw(r) { rider = r; draw(); } };
}

// A tab of the history.
export const seasonTab = { id: 'season', name: 'Season', html(rider) {
  const s = seasonOf(rider), young = isYoung(rider.age), old = (rider.app?.seasons ?? []).filter((o) => o.n !== s?.n).reverse();
  return `${s ? `<p><b>Season ${s.n}: ${esc(gigName(s, s.gig))}, gigs of ${s.year}, ${levelById(s.level).name.toLowerCase()}.</b> ${standing(rider)}</p>${s.races.length || young ? tableHtml(s, { young }) : ''}` : '<p>A season is the five races in turn against the same crews. Start one under Race.</p>'}
    ${old.length ? `<h2>Before</h2><table class="list">${old.map((o) => `<tr><td>Season ${o.n}</td><td>${esc(gigName(o, o.gig))}, ${o.year}</td><td>${young ? 'All five rowed' : `${ordinal(o.place)} of ${o.of}, ${o.points} points`}</td></tr>`).join('')}</table>` : ''}
    ${young ? '' : '<p class="hint">A win is worth as many points as there are gigs, and the last home gets one. The points are this game’s own. A race given up does not count and can be rowed again.</p>'}`;
} };
