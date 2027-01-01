// Journeys round the islands: where each rider has got to, and what the menu, the panel, the end card and the history say of it. A row on one begins where the last one stopped.
// How far the gig has gone over the ground is what counts, not the machine's metres: a stronger stroke, a fair tide and a quick gig all help.
import { JOURNEYS, journeyById, journeyCourse } from '@scilly3d/world/src/scilly/journeys.js';
import { OUTLINE } from '@scilly3d/world/src/scilly/outline.js';
import { TRAINING } from '@scilly3d/world/src/scilly/courses.js';

const LONGEST = 60000; // m: further than anyone rows in one go, so that no row runs off the end of its course
const km = (m) => `${(m / 1000).toFixed(1)} km`;
const made = new Map(), courseOf = (id) => { if (!made.has(id)) made.set(id, journeyCourse(journeyById(id))); return made.get(id); };

// Kept with the rider, as rider.app.journeys: { at: the one picked or null, rowed: { id: metres in all, over as many times round as it has been } }.
const of = (rider) => { rider.app ??= {}; const j = (rider.app.journeys ??= {}); j.rowed ??= {}; return j; };
export const picked = (rider) => journeyById(rider.app?.journeys?.at);
export function pick(rider, id) { of(rider).at = journeyById(id)?.id ?? null; }
export function setRowed(rider, id, metres) { of(rider).rowed[id] = Math.max(0, Math.round(metres)); }

// { rowed, rounds: times right round, along: metres into this one, left, lap, next: { name, in } or null, last: the place passed last or null }
export function progress(rider, id) {
  const { lap, places } = courseOf(id), rowed = rider.app?.journeys?.rowed?.[id] || 0, rounds = Math.floor(rowed / lap), along = rowed - rounds * lap, n = places.find((p) => p.s > along);
  return { rowed, rounds, along, lap, left: lap - along, next: n ? { name: n.name, in: n.s - along } : null, last: places.findLast((p) => p.s <= along)?.name ?? null };
}

// What row.js launches: the course, where to start on it, and the cox's calls.
export function courseFor(rider, id) {
  const j = journeyById(id), { def, lap, places } = courseOf(id), ring = def.points.slice(0, j.points.length), rounds = Math.ceil(LONGEST / lap) + 1, { along } = progress(rider, id), calls = [];
  for (let k = 0; k < rounds; k++) {
    for (const p of places) calls.push({ s: k * lap + p.s, text: p.side ? `${p.name}, to ${p.side}.` : `Here’s ${p.name}.` });
    calls.push({ s: (k + 1) * lap, text: `There’s the quay. That’s you ${j.name[0].toLowerCase()}${j.name.slice(1)}${j.id === 'bishop' ? ' and back' : ''}!` });
  }
  return { course: { id: TRAINING.id, name: j.name, points: [...Array.from({ length: rounds }, () => ring).flat(), ring[0]] }, from: along, calls };
}

// For the panel while rowing.
export function nextText(rider, id) {
  const p = progress(rider, id);
  return `${p.next ? `${p.next.name} in ${p.next.in >= 950 ? km(p.next.in) : `${Math.max(50, Math.round(p.next.in / 50) * 50)} m`}` : `Home in ${p.left >= 950 ? km(p.left) : `${Math.round(p.left / 50) * 50} m`}`} · ${km(p.along)} of ${km(p.lap)}`;
}
// For the end of a row. before: metres in all when it began.
export function outcomeText(rider, id, before) {
  const j = journeyById(id), p = progress(rider, id), { lap } = p, went = km(p.rowed - before);
  if (Math.floor(before / lap) < p.rounds) return `${j.name}: you made it all the way! ${went} on the water today, and ${km(p.along)} into the next time round.`;
  return `${j.name}: ${went} on the water today${p.last ? `, past ${p.last}` : ''}. ${km(p.along)} done, ${km(p.left)} to go. Next time you start from here.`;
}

const at = (e, n) => `${((e - 90000) / 10).toFixed(0)} ${((10000 - n) / 10).toFixed(0)}`;
// The islands from above, the way round, and how much of it is done.
export function mapSvg(rider, id) {
  const j = journeyById(id), p = progress(rider, id), way = `M${[...j.points, j.points[0]].map(([e, n]) => at(e, n)).join('L')}`, c = courseOf(id);
  let i = 0, run = 0; const pts = [...j.points, j.points[0]]; // where the gig is
  const len = (k) => Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]);
  while (i < pts.length - 2 && run + len(i) < p.along) run += len(i++);
  const u = (p.along - run) / len(i), x = pts[i][0] + u * (pts[i + 1][0] - pts[i][0]), y = pts[i][1] + u * (pts[i + 1][1] - pts[i][1]), [gx, gy] = at(x, y).split(' ');
  return `<svg class="jmap" viewBox="-985 -850 1620 1380" role="img" aria-label="${j.name}: ${km(p.along)} of ${km(p.lap)} done"><path class="land" d="${OUTLINE}"/><path class="way" d="${way}"/>${p.along > 0 ? `<path class="done" pathLength="${c.lap.toFixed(0)}" stroke-dasharray="${p.along.toFixed(0)} ${(2 * c.lap).toFixed(0)}" d="${way}"/>` : ''}${j.places.map(([, e, n]) => { const [px, py] = at(e, n).split(' '); return `<circle class="place" cx="${px}" cy="${py}" r="7"/>`; }).join('')}<circle class="gig" cx="${gx}" cy="${gy}" r="21"/></svg>`;
}
const doneText = (p) => `${p.rounds ? `Been round ${p.rounds === 1 ? 'once' : p.rounds === 2 ? 'twice' : `${p.rounds} times`}. ` : ''}${p.along < 1 ? `${km(p.lap)} round.` : `${km(p.along)} of ${km(p.lap)} done${p.last ? `, past ${p.last}` : ''}.`}`;

// The choice of where to row, in Train. changed(): the rider's own record is to be saved.
export function whereMenu(el, changed) {
  let rider = null;
  const draw = () => {
    const j = picked(rider), ids = [[null, TRAINING.name], ...JOURNEYS.map((x) => [x.id, x.name])];
    el.innerHTML = `<h2>Where to row</h2><div class="chips">${ids.map(([id, name]) => `<button type="button" data-where="${id ?? ''}" aria-pressed="${id === (j?.id ?? null)}">${name}</button>`).join('')}</div>
      ${j ? `${mapSvg(rider, j.id)}<p class="blurb">${j.blurb}</p><p class="hint">${doneText(progress(rider, j.id))} Row it a piece at a time: each row starts where the last one stopped.</p>` : '<p class="hint">Round and round the open water west of the harbour. Or pick a journey, and carry on with it from row to row.</p>'}`;
  };
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-where]'); if (!b) return; pick(rider, b.dataset.where); changed(); draw(); });
  return { draw(r) { rider = r; draw(); } };
}

// A tab of the history: every journey, and how far along it the rider is.
export const journeysTab = { id: 'journeys', name: 'Journeys', html: (rider) => `<p>Long ways round the islands, a piece at a time. Pick one under Train.</p>${JOURNEYS.map((j) => { const p = progress(rider, j.id); return `<h2>${j.name}</h2>${p.rowed ? mapSvg(rider, j.id) : ''}<div class="meter" aria-hidden="true"><i style="width:${(100 * p.along) / p.lap}%"></i></div><p>${doneText(p)}</p>`; }).join('')}
  <p class="hint">These ways round were drawn for this game to keep clear of the rocks on its map. They are not for navigation.</p>` };
