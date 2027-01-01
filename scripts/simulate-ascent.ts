// The new Tower by the numbers: that every mix of rules, Guardians, tables, cards and medallions plays out legally, and
// roughly how long a climb lasts. Usage: node scripts/simulate-ascent.ts [floors] [climbs]
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import type { BotId } from '../src/bots/profiles.ts';
import { PACKETS } from '../src/engine/cards.ts';
import { createRng, shuffle } from '../src/engine/rng.ts';
import type { MedallionId, Packet } from '../src/engine/types.ts';
import { ascentRules, clearsFloor, currentTry, placeOf, plantPacket, settleFloor, startAscent, tableOf, takeMedallion } from '../src/meta/ascent.ts';
import { FIRST_GUARDIANS, MEDALLION_IDS, RULE_IDS, TABLE_POOLS, type GuardianId } from '../src/meta/ascent-data.ts';
import { defaultAscent, type AscentClimb, type SaveData } from '../src/meta/save.ts';
import { TOWER_POOL } from '../src/engine/phases.ts';
import { playFloor } from '../src/sim/ascent.ts';

const seedOf = (base: number, i: number) => (base * 1000003 + i).toString(16).padStart(32, '0');
type Out = { floors: number; problems: string[]; slowest: number; events: Record<string, number>; climbs: number[]; cleared: Record<string, [number, number]> };

if (!isMainThread) {
  const { part, parts, floors, climbs } = workerData as { part: number; parts: number; floors: number; climbs: number };
  const out: Out = { floors: 0, problems: [], slowest: 0, events: {}, climbs: [], cleared: {} };
  const guardians: (GuardianId | null)[] = [null, ...FIRST_GUARDIANS, 'pip'];
  const everyone = [...new Set(TABLE_POOLS.flat())];
  for (let i = part; i < floors; i += parts) {
    const seed = seedOf(91, i);
    const rng = createRng(seed, 1);
    // Rule, Guardian and table size go round in step, so every mix comes up equally often.
    const rule = RULE_IDS[i % 4];
    const guardian = guardians[Math.floor(i / 4) % guardians.length];
    const size = 1 + (Math.floor(i / 28) % 3);
    const packets = PACKETS.filter((_, k) => (Math.floor(i / 84) >> k) & 1) as Packet[];
    const medallions = shuffle(MEDALLION_IDS.slice(), rng).slice(0, 3) as MedallionId[];
    const others = shuffle(everyone.filter((b) => b !== guardian), rng);
    const seats: BotId[] = guardian ? shuffle([guardian, ...others.slice(0, size - 1)], rng) : others.slice(0, size);
    const tables = Array.from({ length: 10 }, () => seats);
    const climb = { floor: guardian ? 10 : 1, set: { tier: 1, rule, guardian: guardian ?? 'hoot', tables }, packets, medallions } as unknown as AscentClimb;
    const phases = shuffle(TOWER_POOL.slice(), rng).slice(0, 3);
    const play = playFloor(['hoot', ...seats], seed, phases, ascentRules(climb));
    out.floors++;
    out.slowest = Math.max(out.slowest, play.slowest);
    for (const [k, n] of Object.entries(play.events)) out.events[k] = (out.events[k] ?? 0) + n;
    for (const p of play.problems) out.problems.push(`${seed} ${rule} ${guardian} ${size} [${packets}] [${medallions}]: ${p}`);
  }
  for (let i = part; i < climbs; i += parts) {
    const save = { ascent: { ...defaultAscent(), totals: { climbs: 1, floorsCleared: 0, guardiansBeaten: 0 } }, match: null } as unknown as SaveData;
    let n = 0;
    const next = () => seedOf(1000 + i, n++);
    startAscent(save, next());
    for (;;) {
      const climb = save.ascent!.climb!;
      const { lineup, guardian } = tableOf(climb);
      const attempt = currentTry(save, next());
      const play = playFloor(['hoot', ...lineup], next(), attempt.phases, ascentRules(climb));
      if (play.problems.length > 0) { out.problems.push(...play.problems.map((p) => `climb ${i} floor ${climb.floor}: ${p}`)); break; }
      const cleared = clearsFloor(play.state, guardian ? lineup.indexOf(guardian) + 1 : null);
      const key = `${guardian ? 'Guardian' : 'floor'}, ${lineup.length} opponents`;
      const sum = (out.cleared[key] ??= [0, 0]);
      sum[0] += Number(cleared);
      sum[1]++;
      const report = settleFloor(save, { cleared, place: placeOf(play.state), phases: play.state.players[0].completed.length }, 0, next());
      if (report.end || climb.floor > 200) { out.climbs.push(report.end?.floor ?? climb.floor); break; }
      if (climb.offer?.kind === 'packet') plantPacket(save, climb.offer.ids[0]);
      if (climb.offer?.kind === 'medallion') takeMedallion(save, climb.medallions.length < 3 ? climb.offer.ids[0] : null);
    }
  }
  parentPort!.postMessage(out);
} else {
  const floors = Number(process.argv[2] ?? 20000);
  const climbs = Number(process.argv[3] ?? 2000);
  const parts = Math.max(1, availableParallelism() - 2);
  const outs = await Promise.all(Array.from({ length: parts }, (_, part) => new Promise<Out>((resolve, reject) => {
    new Worker(new URL(import.meta.url), { workerData: { part, parts, floors, climbs } }).on('message', resolve).on('error', reject);
  })));
  const problems = outs.flatMap((o) => o.problems);
  const events: Record<string, number> = {};
  for (const o of outs) for (const [k, n] of Object.entries(o.events)) events[k] = (events[k] ?? 0) + n;
  console.log(`${outs.reduce((n, o) => n + o.floors, 0)} floors. Problems: ${problems.length}. Slowest move ${Math.max(...outs.map((o) => o.slowest)).toFixed(1)} ms.`);
  problems.slice(0, 8).forEach((p) => console.log('  ', p));
  console.log(Object.entries(events).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', '));
  const ends = outs.flatMap((o) => o.climbs).sort((a, b) => a - b);
  if (ends.length > 0) {
    const at = (q: number) => ends[Math.floor(ends.length * q)];
    console.log(`${ends.length} climbs with Professor Hoot's play in her seat: quarter ${at(0.25)}, half ${at(0.5)}, three quarters ${at(0.75)}, best ${ends[ends.length - 1]}`);
    const keys = [...new Set(outs.flatMap((o) => Object.keys(o.cleared)))].sort();
    for (const k of keys) {
      const [won, n] = outs.reduce(([a, b], o) => [a + (o.cleared[k]?.[0] ?? 0), b + (o.cleared[k]?.[1] ?? 0)], [0, 0]);
      console.log(`  ${k}: cleared ${((won / n) * 100).toFixed(1)}% of ${n}`);
    }
  }
  process.exit(problems.length > 0 ? 1 : 0);
}
