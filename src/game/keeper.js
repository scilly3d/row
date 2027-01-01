// Keeps each row as it is rowed: the recording, a copy every few seconds in case the page or the battery goes, and what the end of it changes for the rider.
import { Recorder } from '@scilly3d/machines/src/workout/log.js';
import { Workout } from '@scilly3d/machines/src/workout/engine.js';
import { bestText } from '@scilly3d/machines/src/workout/history-ui.js';
import { beaten, marksOf } from '@scilly3d/machines/src/workout/bests.js';
import { heldBeats, tested } from '@scilly3d/machines/src/workout/zones.js';
import { learnedSteady } from '@scilly3d/machines/src/workout/riders.js';
import { customWord } from '@scilly3d/machines/src/workout/custom.js';
import { newStickers } from '@scilly3d/machines/src/workout/stickers.js';
import { planAfter, planNow } from '@scilly3d/machines/src/workout/plans.js';
import { isYoung } from '@scilly3d/machines/src/workout/sessions.js';

export const idOf = (s) => (s.custom ? customWord(s.custom) : s.id); // a session of the rider's own is known by what it is, so that the same one is the same wherever it came from
const COPY = 5, LIVE = 9; // s between copies of a row; and how old the last one must be before the row counts as cut short, not as going on in another tab
const LEAST = 60;

export class Keeper {
  // log: the machines repository's Log. machineLog: what it is rowed on. kept: false for the tools' test rider, of whom nothing is written down.
  constructor({ log, machineLog, kept = true }) { Object.assign(this, { log, machineLog, kept }); }

  // about: { rider, session, name, kind: 'race' | 'session', voice, warmup, ... }, all of it plain data.
  begin(workout, about, from = null) {
    Object.assign(this, { workout, about, rec: new Recorder(from?.trace), when: from?.when ?? Date.now(), since: 0, over: false });
  }

  update(dt, sample, rate) {
    if (this.over) return;
    this.rec.update(this.workout, sample, rate);
    if ((this.since += dt) > COPY) this.copy();
  }
  stroke(watts, sample) { this.rec.stroke(this.workout.time, watts, sample); }

  copy() {
    this.since = 0;
    if (!this.kept || this.over || !this.workout || this.workout.time < LEAST) return;
    const { source, machine } = this.#on();
    this.log.setNow({ at: Date.now(), when: this.when, about: this.about, workout: this.workout.save(), trace: this.rec.trace, source, machine }).catch(() => {});
  }
  #on() { return { source: this.machineLog.power, machine: this.machineLog.name ?? null }; }

  // The end of it. more: what the app adds to the entry. Gives { entry, trace, entries } once it is written, entry null if it was too short.
  async end(complete, more = {}) {
    this.over = true;
    const { rider, session, name, kind } = this.about, entry = this.rec.entry(this.workout, { rider, ...this.#on(), when: this.when, complete, name, session: idOf(session), kind, ...more });
    if (this.kept) { if (entry) await this.#write(entry, this.rec.trace); await this.log.clearNow(); }
    return { entry: this.kept ? entry : null, trace: this.rec.trace, entries: this.kept ? await this.log.entries(rider.id) : [] };
  }
  #write(entry, trace) { entry.marks = marksOf(trace); return this.log.add(entry, trace); }

  // A row cut short by a closed page or an empty battery, or null. It is not one while another tab is still writing it.
  async left() {
    const now = await this.log.now();
    if (!now) return null;
    if (!(now.workout?.time >= LEAST)) { await this.log.clearNow(); return null; }
    return Date.now() - now.at > LIVE * 1000 ? now : undefined; // undefined: ask again in a while
  }
  // Keep what there is of it, as a row ended early.
  async keep(now) {
    const w = Workout.from(now.workout), r = new Recorder(now.trace), { rider, session, name, kind } = now.about;
    const entry = r.entry(w, { rider, source: now.source, machine: now.machine, when: now.when, complete: false, name, session: idOf(session), kind, ...(now.about.more ?? {}) });
    if (entry) await this.#write(entry, now.trace);
    await this.log.clearNow();
    return entry;
  }
}

// What a finished row changes for its rider, and the lines that say so. Changes the rider; the caller saves.
export function outcome({ rider, entry, trace, entries, workout, session, raced }) {
  const lines = [], young = isYoung(rider.age);
  if (!entry) return lines;
  if (entry.real) {
    const t = !young && tested(rider, entry), learnt = !t && !raced && learnedSteady(rider, workout, session);
    if (t) { rider.steadyWatts = t.to; rider.intensity = 100; lines.push(`You held ${t.watts} W for the 2 km, so your steady watts are now ${t.to}${t.from === t.to ? '' : ` (they were ${t.from})`}. Every target goes by them.`); }
    else if (learnt) { rider.steadyWatts = learnt.to; lines.push(`Your steady watts went up from ${learnt.from} to ${learnt.to}: you held more than your steady for ten minutes.`); }
    rider.seenHr = Math.max(rider.seenHr || 0, heldBeats(trace));
    for (const b of beaten(entries, entry, { young })) lines.push(`New best! ${b.name}: ${bestText(b)}, was ${bestText({ ...b, value: b.was })}.`);
    if (young) for (const s of newStickers(entries, entry)) lines.push(`New sticker: ${s.name}!`);
    const plan = planAfter(rider, entry);
    if (plan) { rider.plan = plan; const n = planNow(rider); lines.push(n.over ? `That was the last row of ${n.plan.name}. Well done!` : `${n.plan.name}: ${n.done} of ${n.of} rows done.`); }
  } else lines.push('Rowed without a machine, so it is kept but does not count towards your goal or bests.');
  return lines;
}
