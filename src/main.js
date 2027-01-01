// The page opens with the start screen, which needs little: choosing a race or a session, who rows, and the machine. The islands are more than ten times as much to fetch,
// so they come after it (row.js) and load behind the menu. Press Shove off before they are there and the row begins as soon as they are.
import { readSwitches } from '@scilly3d/world/src/app/address.js';
import { credits } from '@scilly3d/world/src/app/credits.js';
import { raceMenu } from './race/ui.js';
import { ConnectPanel, driveMachine } from '@scilly3d/machines/src/trainers/index.js';
import { Machine } from './game/machine.js';
import { sessionMenu } from '@scilly3d/machines/src/workout/ui.js';
import { MachineLog } from '@scilly3d/machines/src/workout/machine-log.js';
import { loadRiders, saveRiders } from '@scilly3d/machines/src/workout/riders.js';

const q = readSwitches(location), $ = (s) => document.querySelector(s);
// The islands did not come, or something broke.
const failed = (e) => {
  console.error(e);
  window.__error = e.message;
  for (const s of ['#load-status', '#behind']) $(s).textContent = `Could not start: ${e.message}. Reload the page to try again.`;
};

function start() {
  credits($('#intro .credits'));
  // The row to be ready for: the one asked for in the address, or the one last picked on the menu.
  // ?go is for tools: straight on to the water, with a test rider and a plain sea unless told otherwise.
  const given = Object.fromEntries(['race', 'year', 'gig', 'level', 'others', 'true', 'sea', 'tide', 'date', 'time', 'lifeboats', 'ship'].filter((k) => q.has(k)).map((k) => [k, q.get(k)]));
  if (q.has('go')) { given.sea ??= 'light'; given.tide ??= ['shot', 'date', 'time'].some((k) => q.has(k)) ? 'day' : 'now'; } // stills keep one tide
  const races = raceMenu($('#race-menu'), q.has('go') || Object.keys(given).length ? given : null);

  // A real machine over Bluetooth: each stroke it reports drives the crew, with its power.
  const machine = new Machine(), machineLog = new MachineLog();
  const panel = new ConnectPanel({ onTrainer: (t) => {
    driveMachine(t, machine);
    machineLog.use(t);
    t.on('sample', (s) => machineLog.sample(s));
  } });
  for (const id of ['#btn-connect', '#intro-connect']) $(id).addEventListener('click', () => panel.open());

  const riders = loadRiders();
  const menu = sessionMenu($('#session-menu'), riders, saveRiders, (ok) => { $('#start').disabled = !ok; }, q.has('session') ? { session: q.get('session'), warmup: !q.has('nowarm') } : null);
  for (const b of document.querySelectorAll('#mode button')) b.addEventListener('click', () => {
    $('#intro').classList.toggle('racing', b.dataset.mode === 'race');
    for (const o of document.querySelectorAll('#mode button')) o.setAttribute('aria-pressed', o === b);
  });
  if (q.get('mode') === 'train') $('#mode [data-mode=train]').click();

  const atOnce = q.has('go') || q.has('row'); // no menu to show
  if (!atOnce) { $('#intro').hidden = false; $('#loading').hidden = true; }

  // How the islands are coming along: under the button while the menu is up, and on a card of its own once the rider has shoved off.
  const status = (t) => { $('#load-status').textContent = t; if (!$('#behind').hidden) $('#behind').textContent = t; };
  // Before the islands are there, Shove off puts up the loading card and row.js begins as soon as it can.
  let begin = null, asked = null;
  $('#start').addEventListener('click', () => {
    if (asked) return;
    asked = { who: menu.choice(), pick: $('#intro').classList.contains('racing') ? races.choice() : null };
    $('#loading').hidden = false; $('#intro').hidden = true;
    begin?.(asked).catch(failed);
  });
  // Pressed while the gig behind the menu was being put out: too late for row.js to see.
  const ready = (b) => { $('#behind').hidden = true; begin = b; if (b && asked) b(asked).catch(failed); };

  // A moment for the menu to be drawn before the heavy part is read.
  setTimeout(() => import('./row.js').then(({ start: row }) => row({ q, races, menu, riders, machine, machineLog, status, atOnce, shoved: () => asked, ready })).catch(failed), 50);
}

if (!window.__gone) try { start(); } catch (e) { failed(e); } // __gone: on the way to the explorer (index.html)
