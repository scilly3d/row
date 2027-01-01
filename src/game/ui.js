// Small pieces of the page that go with keeping a row: the offer to go on with one that was cut short, who rows beside you, and a screen that stays on.
import { fmtTime } from '@scilly3d/machines/src/workout/ui.js';
import { isYoung } from '@scilly3d/machines/src/workout/sessions.js';
import { bestText } from '@scilly3d/machines/src/workout/history-ui.js';
import { bestOf } from '../race/ghost.js';
import { idOf } from './keeper.js';

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// left: what Keeper.left() gave. A race cannot be gone on with, as the other crews are home by now.
export function resumeCard(el, left, { onGo, onKeep, onDrop }) {
  const { about, workout, when } = left, race = about.kind === 'race';
  el.innerHTML = `<p><b>${esc(about.rider.name)}’s row was cut short</b> ${esc(about.name)}, ${fmtTime(workout.time)} done, started ${new Date(when).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.</p>
    <div class="chips">${race ? '' : '<button type="button" data-do="go">Carry on with it</button>'}<button type="button" data-do="keep">Keep what I did</button><button type="button" data-do="drop">Throw it away</button></div>`;
  el.hidden = false;
  el.onclick = async (e) => { const b = e.target.closest('button'); if (!b) return; el.hidden = true; await { go: onGo, keep: onKeep, drop: onDrop }[b.dataset.do](); };
}

// Keeps a phone's screen on while rowing. The browser lets go of it whenever the page is hidden, so it is asked for again when the page is back.
let lock = null;
export async function awake(on) {
  try {
    if (!on) { await lock?.release(); lock = null; } else if (!lock || lock.released) lock = (await navigator.wakeLock?.request('screen')) ?? null;
  } catch { lock = null; } // low battery, or an older browser: the screen may go off
}

const STORE = 'scilly-gigs.beside';
// The choice of who rows beside you: your own best, when there is one, and a gig at a set pace. racing(): whether a race is picked; session(): the session picked.
export function withYou(el, { log, races, racing, session }) {
  let c = { best: false, pace: 0 }, best = null, n = 0;
  try { c = { ...c, ...JSON.parse(localStorage.getItem(STORE) || '{}') }; } catch { /* a bad save */ }
  const keep = () => { try { localStorage.setItem(STORE, JSON.stringify(c)); } catch { /* private mode */ } };
  const mmss = (t) => { const m = /^(\d):([0-5]\d)$/.exec(t.trim()); const s = m ? +m[1] * 60 + +m[2] : 0; return s >= 75 && s <= 300 ? s : 0; };
  el.innerHTML = `<h2>Beside you</h2><div class="opts"><label class="mine"><input type="checkbox"> <span></span></label><label class="pacer">A gig holding <input type="text" inputmode="text" maxlength="4" placeholder="2:15"> per 500 m</label></div>`;
  const box = el.querySelector('input[type=checkbox]'), text = el.querySelector('.mine span'), pace = el.querySelector('input[type=text]');
  box.checked = c.best; pace.value = c.pace ? fmtTime(c.pace) : '';
  box.addEventListener('change', () => { c.best = box.checked; keep(); });
  pace.addEventListener('change', () => { c.pace = mmss(pace.value); pace.value = c.pace ? fmtTime(c.pace) : ''; keep(); });
  let young = false;
  return {
    async draw(rider) {
      const mine = ++n, entries = await log.entries(rider.id); if (mine !== n) return;
      young = isYoung(rider.age);
      const race = racing(), id = race ? `race-${races.picked().course}` : idOf(session() ?? {}) ?? '';
      best = young && !race ? null : bestOf(entries, id); // under 14 nobody is set to beat their own power
      el.querySelector('.mine').hidden = !best; el.querySelector('.pacer').hidden = young; el.hidden = !best && young;
      if (best) text.textContent = `Your best (${race ? bestText({ unit: 's', value: best.course.time }) : `${best.workWatts || best.watts} W`}, ${new Date(best.when).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}), stroke for stroke`;
    },
    picked: () => ({ best: c.best, pace: young ? 0 : c.pace }),
  };
}
