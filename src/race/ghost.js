// Gigs that row with you and touch nobody: your own best row again, stroke for stroke, and a gig that holds a set pace.
// Both have the parts of Machine (src/game/machine.js) that GigCrew reads, and go through the same water as you with the same gig,
// so it is a fair race whatever the sea is doing.
import { bests, counted } from '@scilly3d/machines/src/workout/bests.js';

class Crew {
  constructor() { Object.assign(this, { now: 0, driveStart: -10, driveTime: 0.8, power: 0, strokeRate: 0, handicap: 1, began: null }); }
  go() { this.began = this.now; }
  pull(watts, rate) { this.driveStart = this.now; this.power = watts; this.strokeRate = rate; this.driveTime = Math.min(0.85, 0.42 * (60 / rate)); }
  get effort() { return this.power * this.handicap; }
  get phase() {
    const since = this.now - this.driveStart, cycle = 60 / (this.strokeRate || 30);
    if (since > cycle * 1.3) return { phase: 0, rowing: false };
    if (since < this.driveTime) return { phase: (since / this.driveTime) * 0.4, rowing: true };
    return { phase: Math.min(0.999, 0.4 + ((since - this.driveTime) / (cycle - this.driveTime)) * 0.6), rowing: true };
  }
}

// strokes: a trace's, [[seconds from the start, watts, ...]]. When they run out she keeps on at her average, so that there is still somebody to race.
export class GhostCrew extends Crew {
  constructor(strokes) {
    super();
    this.strokes = strokes; this.i = 0;
    const n = strokes.length, span = strokes.at(-1)[0] - strokes[0][0];
    this.mean = strokes.reduce((a, s) => a + s[1], 0) / n; this.gap = Math.min(5, Math.max(1.2, span / Math.max(1, n - 1)));
  }
  update(dt) {
    this.now += dt;
    if (this.began === null) return;
    const t = this.now - this.began, s = this.strokes;
    if (this.i >= s.length) { if (this.now - this.driveStart >= this.gap) this.pull(this.mean, 60 / this.gap); return; }
    if (t < s[this.i][0]) return;
    while (this.i + 1 < s.length && s[this.i + 1][0] <= t) this.i++; // after a slow frame
    const next = s[this.i + 1]?.[0] ?? s[this.i][0] + this.gap;
    this.pull(s[this.i][1], 60 / Math.min(5, Math.max(1.2, next - s[this.i][0])));
    this.i++;
  }
}

// The same watts stroke after stroke. beside(): the rider's own machine while the session has them rest or warm up, when she keeps them company; otherwise null.
export class PaceCrew extends Crew {
  constructor(watts, rate = 24, beside = () => null) { super(); Object.assign(this, { watts, rate, beside }); }
  update(dt) {
    this.now += dt;
    if (this.began === null) return;
    const you = this.beside();
    if (you) { if (you.driveStart !== this.seen) { this.seen = you.driveStart; this.pull(you.power, you.strokeRate || this.rate); } return; }
    if (this.now - this.driveStart >= 60 / this.rate) this.pull(this.watts, this.rate);
  }
}

// The row to race again: the quickest over this course, or the strongest whole one of this session. null without one.
export function bestOf(entries, id) {
  if (id.startsWith('race-')) return bests(entries).find((b) => b.id === `course-${id.slice(5)}`)?.entry ?? null;
  const same = counted(entries).filter((e) => e.session === id && e.complete && e.watts > 0);
  return same.reduce((a, e) => (!a || (e.workWatts || e.watts) > (a.workWatts || a.watts) ? e : a), null);
}
// 500 m in `seconds`, in watts, as Concept2's monitor counts them.
export const wattsFor = (seconds) => 2.8 / (seconds / 500) ** 3;
