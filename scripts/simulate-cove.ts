// Mermaid Cove by the numbers: how hard each phase is, how long each stop takes to win, and that every match plays out
// legally under the Tide and the Current. Usage: node scripts/simulate-cove.ts [matchesPerStop] [roundsPerPhase]
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { COVE_BOT_IDS, decide, type BotId } from '../src/bots/profiles.ts';
import { COVE_STOPS } from '../src/content.ts';
import { TIDE_TRIPS, createGame, step } from '../src/engine/game.ts';
import { observe } from '../src/engine/observation.ts';
import { phaseSequence, phaseText } from '../src/engine/phases.ts';
import { createRng } from '../src/engine/rng.ts';
import type { GameEvent, GameState, MatchRules } from '../src/engine/types.ts';
import { playMatch } from '../src/sim/driver.ts';

const seedOf = (base: number, i: number) => (base * 1000003 + i).toString(16).padStart(32, '0');
type Out = { rounds: Record<string, number[]>; played: Record<string, number>; phase: Record<number, { done: number; turns: number; n: number }>; problems: string[]; passes: number; unders: number; tides: number };

/** Every card is somewhere, exactly once, and the tide has done only what its rule says. */
function audit(events: readonly GameEvent[], state: GameState, problems: string[]): void {
  const ids = [...state.drawPile, ...state.discardPile, ...state.players.flatMap((p) => p.hand), ...state.groups.flatMap((g) => g.cards.map((c) => c.card))].map((c) => c.id);
  if (ids.length !== 108 || new Set(ids).size !== 108) problems.push(`${ids.length} cards, ${new Set(ids).size} different`);
  const t = state.tide;
  if (!t || t.left < 1 || t.left > state.playerCount * TIDE_TRIPS) problems.push(`tide ${JSON.stringify(t)}`);
  for (const e of events) if (e.type === 'draw' && e.source !== 'pile' && t?.high && state.stage === 'play' && state.drawPile.length > 0) problems.push('took a discard at high tide');
}

if (!isMainThread) {
  const { part, parts, matches, rounds } = workerData as { part: number; parts: number; matches: number; rounds: number };
  const out: Out = { rounds: {}, played: {}, phase: {}, problems: [], passes: 0, unders: 0, tides: 0 };
  const play = (key: string, lineup: BotId[], rules: MatchRules, i: number, base: number) => {
    const seed = seedOf(base, i);
    const r = playMatch(lineup, seed, 'cove', rules, undefined, (events, state) => {
      audit(events, state, out.problems);
      for (const e of events) { if (e.type === 'passed') out.passes++; if (e.type === 'tide') out.tides++; if (e.type === 'draw' && e.source === 'under') out.unders++; }
    });
    if (r.stalled) out.problems.push(`stalled ${key} ${seed}`);
    out.problems.push(...r.illegal);
    out.played[key] = (out.played[key] ?? 0) + 1;
    if (r.winners.includes(0)) (out.rounds[key] ??= []).push(r.rounds);
  };
  COVE_STOPS.forEach((s, k) => {
    const rules: MatchRules = { tide: s.tide, ...(s.id === 'c3' ? { current: true as const } : {}) };
    for (let i = part; i < matches; i += parts) play(s.id, ['hoot', ...s.lineup], rules, i, 40 + k);
  });
  // Any mix of Cove bots, any table size, with the Current on: only that it stays legal and finishes.
  const rng = createRng(seedOf(77, part));
  for (let i = part; i < matches; i += parts) play('stress', Array.from({ length: 2 + (i % 5) }, () => COVE_BOT_IDS[rng.below(7)]), { tide: i % 2 ? 'low' : 'high', current: true }, i, 60);
  // Each phase on its own: one Hoot attempts it while three others play a mix.
  phaseSequence('cove').forEach((id, k) => {
    const sum = (out.phase[id] = { done: 0, turns: 0, n: 0 });
    for (let i = part; i < rounds; i += parts) {
      const seed = seedOf(80 + k, i);
      const { state } = createGame({ playerCount: 4, variant: 'cove', seed, rules: { tide: 'low' } });
      state.players.forEach((p, seat) => { p.phase = seat === 0 ? id : 51 + ((i * 3 + seat) % 10); });
      const dice = createRng(seed, 0x626f74);
      for (let a = 0; a < 6000 && state.stage !== 'roundOver'; a++) step(state, decide('hoot', observe(state, state.current), () => dice.next() / 0x100000000));
      sum.n++;
      if (state.players[0].laidDown) { sum.done++; sum.turns += state.players[0].laidTurn ?? 0; }
    }
  });
  parentPort!.postMessage(out);
} else {
  const matches = Number(process.argv[2] ?? 1000);
  const rounds = Number(process.argv[3] ?? 2000);
  const parts = Math.max(1, availableParallelism() - 2);
  const outs = await Promise.all(Array.from({ length: parts }, (_, part) => new Promise<Out>((resolve, reject) => {
    new Worker(new URL(import.meta.url), { workerData: { part, parts, matches, rounds } }).on('message', resolve).on('error', reject);
  })));
  const problems = outs.flatMap((o) => o.problems);
  console.log(`Phases (${rounds} rounds each):`);
  phaseSequence('cove').map((id) => {
    const s = outs.map((o) => o.phase[id]).reduce((a, b) => ({ done: a.done + b.done, turns: a.turns + b.turns, n: a.n + b.n }));
    return { id, rate: s.done / s.n, turns: s.turns / s.done };
  }).sort((a, b) => b.rate - a.rate).forEach((p) => console.log(`  ${p.id}  ${(p.rate * 100).toFixed(1)}%  ${p.turns.toFixed(1)} turns  ${phaseText(p.id)}`));
  console.log(`Stops (${matches} matches each, Professor Hoot in her seat):`);
  for (const s of COVE_STOPS) {
    const won = outs.flatMap((o) => o.rounds[s.id] ?? []).sort((a, b) => a - b);
    const at = (q: number) => won[Math.floor(won.length * q)];
    console.log(`  ${s.id} ${s.featured}: wins ${((won.length / matches) * 100).toFixed(1)}%, rounds to win: quarter ${at(0.25)}, half ${at(0.5)}, three quarters ${at(0.75)}; today 3 stars ${((won.filter((r) => r <= s.stars.three).length / won.length) * 100).toFixed(0)}%, 2+ ${((won.filter((r) => r <= s.stars.two).length / won.length) * 100).toFixed(0)}%`);
  }
  const total = (k: 'passes' | 'unders' | 'tides') => outs.reduce((n, o) => n + o[k], 0);
  console.log(`Tide turns ${total('tides')}, Currents ${total('passes')}, second discards taken ${total('unders')}. Problems: ${problems.length}`);
  problems.slice(0, 5).forEach((p) => console.log('  ', p));
  process.exit(problems.length > 0 ? 1 : 0);
}
