// The page opens with the start screen, which needs little: choosing a race or a session, who rows, and the machine. The islands are more than ten times as much to fetch,
// so they come after it (row.js) and load behind the menu. Press Shove off before they are there and the row begins as soon as they are.
import { readSwitches } from '@scilly3d/world/src/app/address.js';
import { credits } from '@scilly3d/world/src/app/credits.js';
import { raceMenu, resolve } from './race/ui.js';
import { ConnectPanel, SimulatedTrainer, driveMachine } from '@scilly3d/machines/src/trainers/index.js';
import { Machine } from './game/machine.js';
import { Keeper } from './game/keeper.js';
import { resumeCard, withYou } from './game/ui.js';
import { journeysTab, nextText, picked as journeyOf, whereMenu } from './game/journeys.js';
import { seasonCard, seasonPick, seasonTab } from './game/season.js';
import { sessionMenu } from '@scilly3d/machines/src/workout/ui.js';
import { MachineLog } from '@scilly3d/machines/src/workout/machine-log.js';
import { Log, dayOf } from '@scilly3d/machines/src/workout/log.js';
import { dailySession, dayDraw } from '@scilly3d/machines/src/workout/daily.js';
import { historyPage } from '@scilly3d/machines/src/workout/history-ui.js';
import { todayPanel } from '@scilly3d/machines/src/workout/today-ui.js';
import { badge, profilesPage } from '@scilly3d/machines/src/workout/profiles-ui.js';
import { StrokeCoach } from '@scilly3d/machines/src/workout/stroke.js';
import { isYoung } from '@scilly3d/machines/src/workout/sessions.js';
import { cleanRider, loadRiders, saveRiders, tidyRiders } from '@scilly3d/machines/src/workout/riders.js';

const q = readSwitches(location), $ = (s) => document.querySelector(s);
// The islands did not come, or something broke.
const failed = (e) => {
  if (globalThis.__kept) { globalThis.__kept.failed(e); return; } // says so, with a button to try again (world/src/store/page.js)
  console.error(e);
  window.__error = e.message;
  for (const s of ['#load-status', '#behind']) $(s).textContent = `Could not start: ${e.message}. Reload the page to try again.`;
};

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Row again loads the page afresh: whoever just rowed is not asked who they are (row.js leaves their id).
const again = () => { try { const id = sessionStorage.getItem('scilly-gigs.again'); sessionStorage.removeItem('scilly-gigs.again'); return id; } catch { return null; } };

async function start() {
  credits($('#intro .credits'));
  // The row to be ready for: the one asked for in the address, or the one last picked on the menu.
  // ?go is for tools: straight on to the water, with a test rider and a plain sea unless told otherwise.
  const given = Object.fromEntries(['race', 'year', 'gig', 'level', 'others', 'true', 'sea', 'tide', 'date', 'time', 'lifeboats', 'ship'].filter((k) => q.has(k)).map((k) => [k, q.get(k)]));
  if (q.has('go')) { given.sea ??= 'light'; given.tide ??= ['shot', 'date', 'time'].some((k) => q.has(k)) ? 'day' : 'now'; } // stills keep one tide
  const races = raceMenu($('#race-menu'), q.has('go') || Object.keys(given).length ? given : null);

  // A real machine over Bluetooth: each stroke it reports drives the crew, with its power.
  const machine = new Machine(), machineLog = new MachineLog();
  const strokes = new StrokeCoach(), link = { changed() {}, stroke() {} }; // link: row.js hears through it
  const heart = { bpm: 0, at: -Infinity }; // from a belt of its own
  const beats = () => (performance.now() - heart.at < 10000 ? heart.bpm : machineLog.latest.heartRate ?? 0);
  const use = (t) => {
    driveMachine(t, machine);
    machineLog.use(t);
    t.on('sample', (s) => machineLog.sample(s));
    t.on('curve', (c) => strokes.curveOf(c));
    t.on('state', (s) => link.changed(s));
    t.on('stroke', () => link.stroke());
  };
  const panel = new ConnectPanel({ onTrainer: use, onHeart: (belt) => belt.on('sample', (s) => { if (s.heartRate) Object.assign(heart, { bpm: s.heartRate, at: performance.now() }); }) });
  for (const id of ['#btn-connect', '#intro-connect']) $(id).addEventListener('click', () => panel.open());
  if (q.has('sim')) { const t = new SimulatedTrainer({ power: +(q.get('watts') ?? 180), rate: +(q.get('spm') ?? 24) }); panel.trainer = t; use(t); t.connect(); } // a pretend rower, for trying things

  // Who rows, what they have rowed, and what to row today.
  let atOnce = q.has('go') || q.has('row'); // no menu to show
  const riders = loadRiders(localStorage, { empty: true }), log = new Log(), keeper = new Keeper({ log, machineLog, kept: !q.has('go') && !(atOnce && !riders.list.length) }); // nobody to keep it for
  const soon = (p, or) => Promise.race([p, new Promise((done) => setTimeout(done, 3000, or))]); // a browser that never answers does not hold up the start
  let cut = await soon(keeper.left(), null); // a row that was cut short: null for none, undefined while another tab may still be rowing it
  if (cut !== null && q.has('row')) { q.delete('row'); atOnce = false; } // the page was loaded again in the middle of a row, as a phone does when it is short of memory: offer to go on with that row, not a new one in its place
  const rows = await soon(log.entries(), null);
  if (rows && cut !== undefined && tidyRiders(riders, new Set([...rows.map((e) => e.rider), cut?.about.rider.id]))) saveRiders(riders);
  let today = null, menu = null;
  const racing = () => $('#intro').classList.contains('racing');
  const company = withYou($('#with-you'), { log, races, racing, session: () => menu.picked });
  const keep = () => saveRiders(riders), where = whereMenu($('#where'), () => { keep(); today?.draw(menu.rider); });
  const season = seasonCard($('#season'), { choice: () => races.choice(), changed: keep, onRow: (s) => shoveOff({ who: menu.choice(), pick: seasonPick(s, races.picked()) }) });
  const about = (r) => { $('#whois').innerHTML = `${badge(r)}<b>${esc(r.name)}</b><button type="button">Change person</button>`; where.draw(r); season.draw(r); today?.draw(r); if (menu) company.draw(r); };
  menu = sessionMenu($('#session-menu'), riders, saveRiders, (ok) => { $('#start').disabled = !ok; }, q.has('session') ? { session: q.get('session'), warmup: !q.has('nowarm') } : null, about, { profiles: true });
  const history = historyPage($('#history'), { log, riders, save: saveRiders, more: [journeysTab, seasonTab], profiles: true });
  const daily = (r) => dailySession(dayOf(Date.now()), isYoung(r.age));
  const gigOfDay = () => { const { fleet } = resolve({ ...races.picked(), year: new Date().getFullYear() }); return fleet[Math.floor(dayDraw(dayOf(Date.now()), 2) * fleet.length)]; };
  today = todayPanel($('#today'), {
    log, riders, profiles: true,
    onHistory: (r, tab) => { $('#intro').hidden = true; history.open(r.id, tab, null, () => { menu.refresh(); $('#intro').hidden = false; }); },
    onSession: (s) => { menu.pick(s); shoveOff({ who: menu.choice() }); },
    more: (r) => { const d = daily(r), j = journeyOf(r); return `${j ? `<p class="hint"><b>${j.name}.</b> Next: ${nextText(r, j.id)}. Any training row carries on from there.</p>` : ''}<div class="advice"><p><b>${d.name}</b> 15 minutes in ${gigOfDay().name}, the same for everyone today.</p><button type="button" data-do="daily">Row it</button></div>`; },
    onMore: () => { menu.pick(daily(menu.rider)); shoveOff({ who: menu.choice(), gig: gigOfDay() }); },
  });
  about(menu.rider);
  for (const m of ['#session-menu', '#race-menu']) $(m).addEventListener('click', () => company.draw(menu.rider));
  for (const b of document.querySelectorAll('#mode button')) b.addEventListener('click', () => {
    $('#intro').classList.toggle('racing', b.dataset.mode === 'race');
    for (const o of document.querySelectorAll('#mode button')) o.setAttribute('aria-pressed', o === b);
    company.draw(menu.rider);
  });
  if (q.get('mode') === 'train') $('#mode [data-mode=train]').click();

  // Who rows is asked first, and then the start screen is theirs.
  const resume = () => {
    const { session, rider, voice, warmup } = cut.about, left = cut, who = riders.list.find((r) => r.id === rider.id);
    resumeCard($('#resume'), left, { onGo: () => shoveOff({ who: { session, rider: who, voice, warmup, young: isYoung(who.age) }, left }), onKeep: async () => { cut = null; await keeper.keep(left); about(menu.rider); }, onDrop: () => { cut = null; return log.clearNow(); } });
  };
  const theirs = (r) => cut?.about.rider.id === r.id;
  const welcome = (r) => { menu.setRider(r.id); $('#intro').hidden = false; $('#intro .tag').scrollTop = 0; $('#resume').hidden = true; if (theirs(r)) resume(); };
  const who = profilesPage($('#who'), { log, riders, save: saveRiders, onPick: welcome, unfinished: theirs });
  $('#whois').addEventListener('click', (e) => { if (e.target.closest('button')) { $('#intro').hidden = true; who.open(); } });
  if (!atOnce) { const back = riders.list.find((r) => r.id === again()); if (back) welcome(back); else who.open(); $('#loading').hidden = true; }

  // How the islands are coming along: under the button while the menu is up, and on a card of its own once the rider has shoved off.
  const status = (t) => { $('#load-status').textContent = t; if (!$('#behind').hidden) $('#behind').textContent = t; };
  // Before the islands are there, Shove off puts up the loading card and row.js begins as soon as it can.
  // what: { who, pick } for a race, { who, gig?, left? } for a session.
  let begin = null, asked = null;
  const shoveOff = (what) => {
    if (asked) return;
    asked = what;
    $('#loading').hidden = false; $('#intro').hidden = true;
    begin?.(asked).catch(failed);
  };
  $('#start').addEventListener('click', () => shoveOff({ who: menu.choice(), pick: racing() ? races.choice() : null }));
  // Another tab was still rowing when this one opened: look again until it has stopped.
  const look = async () => { if (asked || cut !== undefined) return; cut = await keeper.left(); if (cut) { who.draw(); if (!$('#intro').hidden && theirs(menu.rider)) resume(); } else if (cut === undefined) setTimeout(look, 10000); };
  if (!atOnce) look();
  // Pressed while the gig behind the menu was being put out: too late for row.js to see.
  const ready = (b) => { $('#behind').hidden = true; begin = b; if (b && asked) b(asked).catch(failed); };

  // A moment for the menu to be drawn before the heavy part is read.
  const { heavy = async () => {}, load = (get) => get() } = globalThis.__kept ?? {}; // on a published page: fetched with the bar going, and again if it breaks off
  setTimeout(() => heavy().then(() => load(() => import('./row.js'))).then(({ start: row }) => row({ q, races, menu, riders, machine, machineLog, panel, log, keeper, strokes, beats, company, history, link, status, atOnce, shoved: () => asked, ready })).catch(failed), 50);
}

if (!window.__gone) start().catch(failed); // __gone: on the way to the explorer (index.html)
