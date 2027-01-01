// The rowing: races and training in the gigs. The islands and the sea come from the world repository, which knows nothing of any race,
// and the machines and sessions from the machines repository. main.js has the start screen, and fetches this behind it.
import * as THREE from 'three';
import { callout, createWorld } from '@scilly3d/world/src/app/world.js';
import { bearingOf } from '@scilly3d/world/src/app/grid.js';
import { keepAddress } from '@scilly3d/world/src/app/address.js';
import { createHull } from '@scilly3d/world/src/sea/index.js';
import { seaId } from '@scilly3d/world/src/sea/choice.js';
import { dayWords } from '@scilly3d/world/src/sea/when.js';
import { loadBoat } from '@scilly3d/world/src/boats/load.js';
import { Cameras, VIEWS } from './race/cameras.js';
import { Course, TRAINING } from '@scilly3d/world/src/scilly/courses.js';
import { PacedCrew, fieldWatts, matchUp, seeded } from './race/field.js';
import { Race } from './race/race.js';
import { Crews, GigRig, kitFor } from './race/crew.js';
import { GhostCrew, PaceCrew, bestOf, wattsFor } from './race/ghost.js';
import { Marks } from './race/marks.js';
import { createSpectators } from './race/spectators.js';
import { besideText, hullColour, ordinal, raceStrip, resolve, resultHtml } from './race/ui.js';
import { bindControls } from './game/machine.js';
import { idOf, outcome } from './game/keeper.js';
import * as journeys from './game/journeys.js';
import { addRace, seasonCrews, standing as seasonSays, tableHtml } from './game/season.js';
import { awake } from './game/ui.js';
import { WaterSound } from './game/sound.js';
import { Workout } from '@scilly3d/machines/src/workout/engine.js';
import { INTENSITY, SESSIONS, isYoung, planOf } from '@scilly3d/machines/src/workout/sessions.js';
import { sessionPanel, summaryHtml, fmtTime } from '@scilly3d/machines/src/workout/ui.js';
import { Coach } from '@scilly3d/machines/src/workout/coach.js';
import { feelHtml } from '@scilly3d/machines/src/workout/history-ui.js';
import { intensityAfter } from '@scilly3d/machines/src/workout/suggest.js';
import { strokePanel } from '@scilly3d/machines/src/workout/stroke.js';
import { beatZone, paceOf } from '@scilly3d/machines/src/workout/zones.js';
import { where } from '@scilly3d/world/src/debug/fly.js';
import { saveRiders, cleanRider } from '@scilly3d/machines/src/workout/riders.js';

const $ = (s) => document.querySelector(s);
const FAINT = 0.42; // how much is seen of your own best row: a gig with nobody in her
const tick = () => new Promise((r) => setTimeout(r, 0));

// From main.js: the switches, the menus and what was connected on them. atOnce: no menu is up. shoved(): what to row, if the rider has pressed Shove off already.
// ready(begin): called once a row can start, with what starts one; or with null if it has.
// link: what the machine's Bluetooth link does is told to link.changed(state) and each stroke to link.stroke().
export async function start({ q, races, menu, riders, machine, machineLog, panel, log, keeper, strokes, beats, company, history, link, status, atOnce, shoved, ready }) {
  const has = (...k) => k.some((n) => q.has(n));
  q.delete('ship'); // the menu has it
  let voice = true;
  const say = (text, tone = 'info') => {
    callout(text, tone);
    if (voice && globalThis.speechSynthesis) {
      speechSynthesis.cancel();
      speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(text), { rate: 1.05 }));
    }
  };
  const world = await createWorld(q, { status, say, conditions: async ({ live }) => {
    if (live && (q.has('go') || races.sea() === 'live')) { status('Asking the Met Office about the sea…'); await Promise.race([live, new Promise((r) => setTimeout(r, 6000))]); }
    live?.then(() => races.draw());
    return races.choice().sea;
  } });
  const { ctx, scene, camera, geography, sea, fly } = world;

  if (q.has('auto')) machine.auto = true;
  if (q.has('spm')) machine.autoRate = +q.get('spm');
  if (q.has('watts')) machine.autoWatts = +q.get('watts');
  const controls = bindControls(machine, document.body);
  controls.camera = +(q.get('cam') ?? 0);
  const cameras = new Cameras(camera);
  const sound = new WaterSound(ctx.sound);
  // Everything afloat for this row: { race, boats, crews, marks, spectators }. launch() makes it.
  let fleet = null, year = ctx.raceYear, raced = false;

  let running = false, finished = false, rowed = 0;
  let workout = null, session = null, rider = null, coach = null, strip = null, lastDrive = machine.driveStart;
  // Held: the row stands still. 'lost': the machine's link went; 'back': it is there again and waits for a stroke; 'gone': it did not come back.
  const pull = strokePanel($('#stroke')); // how each stroke is made
  let held = null;
  const live = () => running && !finished;
  const hold = (why) => {
    held = why; fleet.race.paused = !!why; $('#held').hidden = !why;
    if (why) $('#held p').textContent = { lost: 'Lost the link to your machine. Trying to get it back…', back: 'Your machine is back. Pull a stroke to go on.', gone: 'Your machine did not come back.' }[why];
    if (why !== 'lost') return;
    keeper.copy(); machine.auto = false;
  };
  // A lost link stops the row where it is until the machine is back and a stroke is pulled, or the rider goes on without it.
  link.changed = (s) => { if (s === 'reconnecting' && live()) hold('lost'); else if (s === 'connected' && held) hold('back'); else if (s === 'disconnected' && held) hold('gone'); };
  link.stroke = () => { if (held === 'back') hold(null); };
  $('#held button').addEventListener('click', () => hold(null));
  $('#held .again').addEventListener('click', () => panel.open());
  const sessionUi = sessionPanel($('#session'), () => workout?.skip()); $('#session .next').insertAdjacentHTML('beforebegin', '<div class="beside"></div>'); let frames = 0;

  // A journey round the islands, when this row is a piece of one: { id, before: metres of it done when the row began, from: where on the course that is }.
  let way = null, wayKept = -Infinity;
  const onWay = () => {
    const r = riders.list.find((x) => x.id === rider.id) ?? rider;
    journeys.setRowed(r, way.id, way.before + Math.max(0, fleet.player.s - way.from)); if (r !== rider) rider.app = r.app; if (!(workout.time - wayKept < 5)) { wayKept = workout.time; saveRiders(riders); } // so that a closed page loses little
  };

  // Put gigs on the water. pick: from raceMenu, or the same shape with a course of our own.
  const launch = async (pick, entries) => {
    year = ctx.raceYear = pick.year; ctx.lifeboats = pick.lifeboats;
    if (JSON.stringify(pick.sea) !== JSON.stringify(sea.conditions)) await sea.setConditions(pick.sea);
    const course = new Course(pick.course); if (pick.calls) course.calls = pick.calls; ctx.course = pick.level ? course : null; // the kayakers keep out of a race's way
    await world.ships({ sea: pick.sea, which: pick.ship, racing: !!pick.level });
    await Promise.all(entries.map(async (e) => {
      e.model = await loadBoat(e.boat, year);
      e.hull = createHull({ ...e.boat.dims, mass: e.boat.mass ?? 950 }); // kg with her crew; estimated unless she has her own
    }));
    const race = new Race({ course, sea, entries, from: pick.from ?? 0 });
    for (const b of race.boats) {
      b.rig = new GigRig(b.model);
      scene.add(b.model); if (!b.faint) sea.addWake(b.hull);
    }
    const crewOf = (b) => ({ rig: b.rig, kit: kitFor(b.boat, year, hullColour(b.boat, year)) });
    const there = race.boats.filter((b) => !b.faint);
    const crews = new Crews(there.map(crewOf)); crews.boats = there;
    scene.add(crews.group);
    for (const b of race.boats) if (b.faint) b.model.traverse((o) => { if (o.isMesh && o.name !== 'watermask') { o.material = Object.assign(o.material.clone(), { transparent: true, opacity: FAINT }); o.castShadow = false; } });
    const marks = pick.level ? new Marks(course, there.length) : null;
    if (marks) scene.add(marks.group);
    const spectators = pick.level && q.get('launches') !== '0'
      ? await createSpectators({ year, today: ctx.year, lifeboats: ctx.lifeboats, course, gigs: race.boats, createHull, seed: pick.seed, level: pick.sea.tide.level, heightAt: geography.heightAt }) : null;
    for (const b of spectators?.boats ?? []) { scene.add(b.model); sea.addWake(b.hull); }
    // The gig that lay behind the menu goes home.
    if (fleet) {
      for (const b of fleet.race.boats) { scene.remove(b.model); sea.removeWake(b.hull); }
      scene.remove(fleet.crews.group);
    }
    fleet = { race, crews, marks, spectators, player: race.player };
  };

  // Who rows beside you: your best of this row again, or a gig that keeps a pace, as picked on the menu.
  const alongside = async (with_, id, boat, handicap) => {
    const out = [];
    if (with_.best && (raced || !isYoung(rider.age))) { const e = bestOf(await log.entries(rider.id), id), t = e && await log.trace(e.id); if (t?.strokes.length > 5) out.push({ boat: { ...boat, name: 'Your best' }, machine: Object.assign(new GhostCrew(t.strokes), { handicap }), apart: true, faint: true }); }
    if (with_.pace) out.push({ boat: { ...boat, name: 'Pace gig' }, machine: Object.assign(new PaceCrew(wattsFor(with_.pace), 24, () => (['rest', 'warm', 'cool'].includes(workout.block?.kind) ? machine : null)), { handicap }), apart: true });
    return out;
  };
  const beginRace = async (pick, who) => {
    rider = who.rider; voice = who.voice; raced = true;
    session = SESSIONS.find((x) => x.id === 'just-row');
    pick.seed = +(q.get('seed') ?? Math.floor(Math.random() * 1e6));
    const m = matchUp(rider, pick.level, pick.trueWatts);
    machine.handicap = m.handicap;
    const rest = pick.fleet.filter((b) => b !== pick.gig), rnd = seeded(pick.seed);
    const drawn = rest.length ? rest.map((b) => [rnd(), b]).sort((a, b) => a[0] - b[0]).map(([, b]) => b).slice(0, pick.others)
      : Array.from({ length: pick.others }, (_, i) => ({ ...pick.gig, id: `${pick.gig.id}-${i + 2}`, name: `${pick.gig.name} ${i + 2}` })); // only until the real gigs are in
    const watts = fieldWatts(drawn.length, m.field, pick.seed), crews = pick.season ? seasonCrews(pick.season, rider, pick.trueWatts) : drawn.map((boat, i) => ({ boat, watts: watts[i] }));
    const entries = crews.map(({ boat, watts: w }, i) => ({ boat, machine: new PacedCrew(w, pick.seed + i * 17 + 1) }));
    entries.splice(Math.floor(rnd() * (entries.length + 1)), 0, { boat: pick.gig, machine, player: true });
    entries.push(...await alongside(company.picked(), `race-${pick.course.id}`, pick.gig, m.handicap));
    await launch(pick, entries);
    workout = new Workout([{ kind: 'free', effort: null, label: pick.course.name }], { steadyWatts: rider.steadyWatts });
    const course = { id: pick.course.id, name: `${pick.course.name} race` };
    keeper.begin(workout, { rider: { ...rider }, session: { id: `race-${pick.course.id}` }, name: course.name, kind: 'race', voice, more: { course } });
    document.body.classList.add('in-race');
    strip = raceStrip($('#race')); $('#race').hidden = false;
    fleet.pick = pick;
    fleet.race.start();
  };
  // straight: from the address, which says what sea and what day. The menu has them for a race only.
  // gig: another than the one picked. left: a row that was cut short, to go on with (keeper.js).
  const beginSession = async (c, straight = false, gig = null, left = null) => {
    session = c.session; rider = c.rider; voice = c.voice !== false;
    workout = left ? Workout.from(left.workout) : new Workout(planOf(session, { warmup: c.warmup }), { steadyWatts: rider.steadyWatts, intensity: rider.intensity });
    const id = left ? left.about.more?.journey?.id : journeys.picked(rider)?.id, trip = id ? journeys.courseFor(rider, id) : null;
    way = trip && { id, before: journeys.progress(rider, id).rowed, from: trip.from };
    keeper.begin(workout, { ...(way && { more: { journey: { id, name: trip.course.name } } }), rider: { ...rider }, session, name: session.short ? `Today’s row: ${session.short.toLowerCase()}` : session.name, kind: 'session', voice, warmup: c.warmup }, left);
    coach = new Coach(say, { young: c.young });
    const picked = races.choice(), r = straight ? picked : resolve({ ...picked, course: 'nut-rock', gig: picked.gig.id, sea: 'light' });
    const boat = gig ?? r.gig;
    await launch({ ...r, course: TRAINING, ...trip, level: null }, [{ boat, machine, player: true }, ...(left ? [] : await alongside(company.picked(), idOf(session), boat, 1))]);
    fleet.race.state = 'racing'; for (const b of fleet.race.boats) if (b.apart) b.machine.go(); // no start to wait for
  };
  // Once the menu is out of the way (main.js).
  const go = async (f) => {
    status('Rowing out…');
    await tick();
    await f();
    $('#loading').hidden = true; $('#btn-end').hidden = $('#btn-stroke-coach').hidden = false;
    running = true; awake(true);
  };
  const finish = async () => {
    if (finished) return;
    finished = true;
    awake(false); hold(null);
    const whole = workout.done; workout.finish(); if (way) { wayKept = -Infinity; onWay(); }
    const { race, player, pick } = fleet, home = raced && player.finish !== null, place = race.order().indexOf(player) + 1;
    if (raced) $('#finish-title').textContent = home ? `${ordinal(place)} in ${player.boat.name}` : 'Race given up';
    const title = raced ? `${pick.course.name}, ${pick.course.from} to ${pick.course.to}, ${pick.sea.measured ? '' : `${pick.sea.name.toLowerCase()}, `}${pick.tide === 'day' || pick.sea.measured ? `${dayWords(pick.sea)}, ` : ''}the gigs of ${year}. Tide: ${pick.sea.tideText.replace(/^At St Mary's now: /, '')}` : `${session.name}, ${(rowed / 1000).toFixed(2)} km over the ground.`;
    const show = (extra) => { $('#summary').innerHTML = (home ? resultHtml(race, year) : '') + summaryHtml(workout, title, machineLog.describe(), extra); };
    show([]); $('#finish').hidden = false; $('#session').hidden = $('#race').hidden = $('#stroke').hidden = true; $('#again').disabled = true;
    try {
      const open = session.blocks.some((b) => b.kind === 'free'); // one that ends when the rider likes is always whole
      const kept = await keeper.end(raced ? home : whole || open, raced ? { course: { id: pick.course.id, name: `${pick.course.name} race`, ...(home ? { time: Math.round(player.finish * 10) / 10, place, of: race.order().length, placeText: `${ordinal(place)} of ${race.order().length}` } : {}), level: pick.level.id, gig: player.boat.id, year } } : way ? { journey: { id: way.id, metres: Math.round(Math.max(0, player.s - way.from)) } } : {});
      const r = riders.list.find((x) => x.id === rider.id);
      if (!kept.entry || !r) { if (way) show([journeys.outcomeText(rider, way.id, way.before)]); return; }
      const season = home && pick.season ? addRace(r, pick.course.id, race) : null;
      show([...(season ? [`Season: ${seasonSays(r)}`] : []), ...(way ? [journeys.outcomeText(r, way.id, way.before)] : []), ...outcome({ rider: r, ...kept, workout, session, raced })]); saveRiders(riders);
      const asks = !raced && workout.blocks.some((b) => b.effort), more = document.createElement('div'); more.className = 'after';
      if (way) $('#summary').insertAdjacentHTML('beforeend', journeys.mapSvg(r, way.id)); if (season) $('#summary').insertAdjacentHTML('beforeend', tableHtml(season, { young: isYoung(r.age) }));
      more.innerHTML = `<p><b>How was it?</b></p>${feelHtml(null)}<p class="note feel-said"></p><button type="button" class="all">All about this row</button>`;
      $('#summary').append(more);
      const was = r.intensity;
      more.addEventListener('click', async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (!b.dataset.feel) { $('#finish').hidden = true; history.open(r.id, 'rows', kept.entry.id, () => { $('#finish').hidden = false; }); return; }
        for (const o of more.querySelectorAll('[data-feel]')) o.setAttribute('aria-pressed', o === b);
        kept.entry.feel = b.dataset.feel; await log.change(kept.entry);
        const to = asks && kept.entry.real ? intensityAfter({ intensity: was }, b.dataset.feel, INTENSITY) : null; r.intensity = to ?? was; saveRiders(riders);
        more.querySelector('.feel-said').textContent = to === null ? 'Noted.' : `Your targets go ${to > was ? 'up' : 'down'} 5% from the next row, to ${to}%.`;
      });
    } finally { $('#again').disabled = false; }
  };
  $('#btn-end').addEventListener('click', () => { if (running) finish(); });
  $('#again').addEventListener('click', () => { try { sessionStorage.setItem('scilly-gigs.again', rider.id); } catch { /* private mode: they are asked who they are */ } address.leave(atMenu()); });
  if (q.has('go')) {
    const age = +(q.get('age') ?? 0);
    const who = { rider: cleanRider({ name: 'Test', age, steadyWatts: q.get('steady') ?? 150, intensity: q.get('int') ?? 100 }), voice: false, young: age > 0 && age < 14 };
    if (q.has('journey')) { journeys.pick(who.rider, q.get('journey')); journeys.setRowed(who.rider, q.get('journey'), +(q.get('from') ?? 0)); }
    if (q.has('race')) await go(() => beginRace(races.choice(), who));
    else await go(() => beginSession({ ...who, session: SESSIONS.find((x) => x.id === q.get('session')) ?? SESSIONS[0], warmup: !q.has('nowarm') }, true));
  } else if (q.has('row')) { // a row that an address was copied from, by whoever rows here
    await go(() => (q.get('row') === 'race' ? beginRace(races.choice(), menu.choice()) : beginSession(menu.choice(), true)));
  }
  const begin = ({ who, pick, gig = null, left = null }) => go(() => (pick ? beginRace(pick, who) : beginSession(who, false, gig, left)));
  let asked = null;
  if (!atOnce) {
    asked = shoved();
    if (asked) await begin(asked);
    else { // behind the menu: the gig last picked, lying off the start
      const p = races.choice();
      await launch({ ...p, level: null }, [{ boat: p.gig, machine, player: true }]);
    }
  }
  const keep = () => { keeper.copy(); if (way) { wayKept = -Infinity; onWay(); } };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (live()) keep(); } else if (live()) awake(true); });
  addEventListener('pagehide', () => { if (live()) keep(); });

  $('#btn-stroke-coach').addEventListener('click', (e) => { const on = ($('#stroke').hidden = !$('#stroke').hidden); e.currentTarget.classList.toggle('on', !on); pull.update(strokes, machineLog.source !== 'none'); try { localStorage.setItem('scilly-gigs.stroke', on ? '' : '1'); } catch { /* private mode */ } });
  try { if (localStorage.getItem('scilly-gigs.stroke')) $('#btn-stroke-coach').click(); } catch { /* private mode */ }
  const tip = new THREE.Vector3(), vel = new THREE.Vector3();
  let since = 0, place = 0, placeSaid = 0;
  const splashes = (b, was) => {
    // The catch: six blades go in together. Only near the camera, where it can be seen.
    if (!b.rig.driving || was || b.hull.position.distanceToSquared(camera.position) > 150 * 150) return;
    for (let n = 1; n <= 6; n++) {
      const o = b.rig.oars[n];
      if (!o) continue;
      b.rig.along(n, o.tip - 0.3, tip).applyMatrix4(b.model.matrixWorld);
      vel.set(0, 0, -2.5).applyQuaternion(b.hull.quaternion).add(b.hull.velocity);
      sea.splash({ x: tip.x, z: tip.z, vx: vel.x, vz: vel.z, strength: Math.min(1, b.machine.effort / 300) });
    }
  };
  const before = (dt) => {
    controls.update();
    const { race, player } = fleet, rowing = live() && !held;
    if (held && machine.driveStart !== lastDrive) { lastDrive = machine.driveStart; if (held !== 'lost') hold(null); } // somebody rows on without it
    if (running) race.update(dt);
    for (const e of race.take()) {
      if (e.type === 'line' || e.type === 'set' || e.type === 'mark' || e.type === 'clash') say(e.text, 'info');
      if (e.type === 'go') say(e.text, 'good');
      if (e.type === 'home') { say('Easy all! Well rowed.', 'good'); since = 0.001; }
    }
    if (since > 0 && raced && (since += dt) > 5) { since = 0; finish(); }
    machine.update(dt);
    if (rowing && race.state === 'racing') {
      const heard = { ...machineLog.latest, heartRate: beats() };
      if (machine.driveStart !== lastDrive) { lastDrive = machine.driveStart; workout.stroke(); keeper.stroke(machine.power, heard); strokes.stroke(heard, machine.strokeRate); pull.update(strokes, machineLog.source !== 'none'); }
      const watts = machine.phase.rowing ? machine.power : 0;
      workout.update(dt, watts); keeper.update(dt, heard, machine.strokeRate);
      if (coach) { coach.update(dt, workout, watts, machine.strokeRate); sessionUi.update(workout, watts, machineLog.now(), machine.strokeRate); }
      if (raced) {
        const now = race.order().indexOf(player) + 1;
        if (now !== place && race.time > 20 && race.time - placeSaid > 12) { if (place && now < place) say(now === 1 ? 'You’re in front!' : `Up to ${ordinal(now)}!`, 'good'); place = now; placeSaid = race.time; }
      }
      if (workout.done) finish();
    }
  };
  const step = (dt, time) => {
    const { race, spectators, player: { hull, crew } } = fleet, { x, z } = hull.position;
    race.step(dt, time, running ? controls.steer : 0);
    if (live() && !held && race.state === 'racing') rowed += Math.hypot(hull.position.x - x, hull.position.z - z);
    spectators?.step(dt, sea, time, race.state === 'ready' || race.state === 'lining up' ? 0 : crew.speed);
  };
  // All that the gigs and their crews show, and the eye with them.
  const after = (dt) => {
    const { race, crews, marks, spectators, player } = fleet;
    for (const b of race.boats) {
      b.model.position.copy(b.hull.position); b.model.quaternion.copy(b.hull.quaternion);
      const was = b.rig.driving, moving = race.state === 'racing' || race.state === 'done';
      b.model.updateMatrixWorld();
      const near = b.hull.position.distanceToSquared(camera.position) < 200 * 200; // further off the blades cannot be told apart
      b.rig.pose(moving ? b.machine.phase : { phase: 0, rowing: false }, b.crew.rudder, near ? world.surface : null, dt);
      b.model.updateMatrixWorld();
      if (!b.faint) splashes(b, was);
    }
    for (const b of spectators?.boats ?? []) { b.model.position.copy(b.hull.position); b.model.quaternion.copy(b.hull.quaternion); }
    const view = VIEWS[controls.camera % VIEWS.length];
    marks?.update(sea, world.time);
    if (fly.on) fly.update(dt, world.ground); else cameras.update(dt, controls.camera, player.hull, player.model, world.ground);
    crews.update(fly.on || view.who === undefined ? null : { gig: crews.boats.indexOf(player), who: view.who }, q.has('shot') ? null : camera); // after the camera has moved. Tools may move it again, so they get every crew
  };
  const written = () => {
    const { race, player } = fleet, { hull } = player, view = VIEWS[controls.camera % VIEWS.length];
    sound.set(0, Math.abs(player.crew.speed), camera.position.distanceTo(hull.position));

    $('#hud-time').textContent = fmtTime(raced ? player.finish ?? race.time : workout?.time ?? 0);
    $('#hud-knots').textContent = (Math.hypot(hull.velocity.x, hull.velocity.z) * 1.94384).toFixed(1);
    $('#hud-pace').textContent = machine.phase.rowing && machine.power > 0 ? fmtTime(paceOf(machine.power)) : '–';
    $('#hud-metres').textContent = Math.floor(workout?.metres ?? 0);
    const bpm = beats(), zone = bpm && beatZone(bpm, rider ?? menu.rider, isYoung((rider ?? menu.rider).age));
    $('#hud-heart').parentElement.hidden = !bpm; if (bpm) { $('#hud-heart').textContent = bpm; $('#hud-zone').textContent = `heart, ${zone.name}`; }
    $('#hud-spm').textContent = machine.strokeRate || '–';
    $('#hud-watts').textContent = machine.phase.rowing ? Math.round(machine.power) : '–';
    $('#hud-course').textContent = `${String(Math.round(bearingOf(hull.heading)) % 360).padStart(3, '0')}°`;
    $('#btn-auto').classList.toggle('on', machine.auto);
    $('#btn-cam').textContent = view.name;
    if (live() && ++frames % 15 === 0) { if (way) onWay(); $(raced ? '#race .beside' : '#session .beside').textContent = [way && journeys.nextText(rider, way.id), besideText(race)].filter(Boolean).join(' · '); }
    if (strip && !finished) strip(race, year); // none until the crews are on the water
  };
  const named = () => [
    ...fleet.race.boats.map((b) => [b.model, b.boat.name]), ...(fleet.spectators?.boats ?? []).map((b) => [b.model, b.boat.name]),
    [fleet.crews.group, 'a crew'], ...(fleet.marks ? [[fleet.marks.group, 'a race mark']] : []),
  ];
  // The switches that bring the game back as it is now.
  const standing = () => {
    const p = fleet.pick ?? races.choice(), c = sea.conditions;
    // A tide taken from the clock cannot be had again, so the nearest of the held ones stands in for it.
    const tide = p.tide === 'now' ? (c.tide.level < -1.2 ? 'low' : c.tide.level > 1.2 ? 'high' : 'mid') : p.tide;
    return new URLSearchParams({ ...(fleet.pick ? { race: p.course.id, level: p.level.id, others: p.others, seed: p.seed } : {}), ...((p.ship ?? 'today') === 'today' ? {} : { ship: p.ship }), gig: fleet.player.boat.id, year, sea: seaId(c), tide, ...(tide === 'day' ? { date: c.date, time: c.time } : {}), fly: where(camera).join() });
  };
  const about = () => {
    const p = fleet.pick, c = sea.conditions;
    return { scene: `${p ? p.course.name : running ? 'Training' : 'Menu'}, ${year}, ${c.name}, tide ${c.tide.level.toFixed(1)} m, ${fmtTime(fleet.race.time)} in, ${fly.on ? 'flying' : `${VIEWS[controls.camera % VIEWS.length].name} view`}`,
      gigs: fleet.race.boats.map((b) => ({ name: b.boat.name, at: b.hull.position.toArray().map((v) => +v.toFixed(1)), heading: +b.hull.heading.toFixed(2) })) };
  };
  const land = () => { fly.end(); cameras.last = null; };
  world.tools({ named, about, standing,
    go: (place) => { const was = fly.on; fly.begin(place); return !was; }, back: () => { if (fly.on) land(); },
    key: (e) => { if (e.code === 'KeyF') { if (fly.on) land(); else fly.begin(); } },
    reload: () => ({ words: `The game has been updated since you opened it. Load the new one to take photos.${running && !finished ? ' That ends this row.' : ''}`, button: 'Load the new one' }),
  });
  controls.off = () => fly.on || world.still();
  // Everything that brings this view back, for the address. A race is brought back at its start, with the same crews.
  const atMenu = () => ({ ...races.address(), ...($('#intro').classList.contains('racing') ? {} : { mode: 'train', ...menu.address() }) });
  const asItIs = () => {
    const { fly: eye, ...s } = Object.fromEntries(standing()), pick = fleet.pick, c = sea.conditions;
    const own = running ? { ...s, tide: races.address().tide ?? c.moment, row: pick ? 'race' : 'train', ...(pick ? { true: pick.trueWatts ? 1 : null } : menu.address()), lifeboats: ctx.lifeboats === 'all' ? null : ctx.lifeboats }
      : atMenu();
    return { ...own, ...(fly.on && { fly: eye, pace: Math.round(fly.speed) }), cam: controls.camera % VIEWS.length || null, auto: machine.auto ? 1 : null, ...(sea.near?.on && { near: q.get('near') || 1 }) };
  };
  if (q.has('fly')) { fly.begin(q.get('fly').split(',').map(Number)); if (q.has('pace')) fly.pace(+q.get('pace')); }
  const address = has('shot', 'bench') ? { leave: () => location.reload() } : keepAddress(q, asItIs);
  if (asked || atOnce) $('#loading').hidden = false; // back up till there is something to see
  await world.prepare?.(); // ready for the graphics card first
  world.run({ before, tick: step, after, panel: written, get hull() { return fleet.player.hull; },
    afloat: () => ({ race: fleet.race, following: fleet.spectators?.boats.map((b) => b.boat.id) ?? [], launches: fleet.spectators?.boats.map((b) => b.hull) ?? [] }),
  }, { machine, controls, get fleet() { return fleet; }, get hull() { return fleet.player.hull; }, finish, get workout() { return workout; }, log, strokes, hold, panel, machineLog });
  if (asked || atOnce) $('#loading').hidden = true;
  ready(asked || atOnce ? null : begin);
}
