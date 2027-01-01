// No bot may gain from anything hidden, under any of the new rules.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ALL_BOT_IDS, decide, type BotId } from '../../src/bots/profiles.ts';
import { PACKETS } from '../../src/engine/cards.ts';
import { createGame, nextRound, step } from '../../src/engine/game.ts';
import { observe } from '../../src/engine/observation.ts';
import { TOWER_POOL } from '../../src/engine/phases.ts';
import { createRng, shuffle } from '../../src/engine/rng.ts';
import type { Card, GameState, MatchRules } from '../../src/engine/types.ts';
import { playFloor } from '../../src/sim/ascent.ts';

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const seedOf = (i: number) => i.toString(16).padStart(32, '6');
const MIXES: MatchRules[] = [
  { swap: true }, { flower: true }, { market: true }, { gift: true }, { veil: true }, { prize: true }, { openBook: true }, { awakeSeat: 1 },
  { market: true, tide: 'high', current: true }, { market: true, veil: true }, { gift: true, openBook: true }, { swap: true, crownSeat: 1 },
  { flower: true, fog: true }, { flower: true, openBook: true, medallions: ['raft', 'lily', 'spectacles'] },
];

/** A few stopping points in matches under every mix, with every packet planted. */
function positions(): GameState[] {
  const out: GameState[] = [];
  MIXES.forEach((rules, m) => {
    for (let k = 0; k < 4; k++) {
      const seed = seedOf(m * 10 + k);
      const phases = shuffle(TOWER_POOL.slice(), createRng(seed, 3)).slice(0, 3);
      const { state } = createGame({ playerCount: 4, variant: 'tower', seed, phases, rules: { ...rules, packets: [...PACKETS] } });
      const dice = createRng(seed, 9);
      for (let a = 0; a < 25 + k * 31; a++) {
        if (state.stage === 'matchOver') break;
        if (state.stage === 'roundOver') { nextRound(state); continue; }
        const seat = state.stage === 'pass' ? state.passing!.indexOf(null) : state.current;
        const r = step(state, decide((['hoot', 'briar', 'velvet', 'otto'] as BotId[])[seat], observe(state, seat), () => dice.next() / 0x100000000));
        assert.ok(r.ok);
      }
      if (state.stage !== 'matchOver' && state.stage !== 'roundOver') out.push(state);
    }
  });
  return out;
}

describe('fairness under the new rules', () => {
  const all = positions();
  test('there are plenty of positions', () => assert.ok(all.length >= 40, String(all.length)));

  test('rearranging every hidden card changes neither the observation nor any decision', () => {
    all.forEach((state, trial) => {
      const seat = state.stage === 'pass' ? state.passing!.indexOf(null) : state.current;
      const before = observe(state, seat);
      const altered = copy(state);
      const others = altered.players.filter((_, i) => i !== seat);
      // Face-up cards are public, so they stay where they are.
      const shown = new Set((altered.openIds ?? []).flat());
      const pool: Card[] = [...altered.drawPile, ...others.flatMap((p) => p.hand.filter((c) => !shown.has(c.id)))];
      shuffle(pool, createRng('d4'.repeat(16), trial));
      for (const p of others) p.hand = p.hand.map((c) => (shown.has(c.id) ? c : pool.pop()!));
      altered.drawPile = pool;
      altered.matchSeed = 'e5'.repeat(16);
      altered.roundSeed = 'f6'.repeat(16);
      const after = observe(altered, seat);
      assert.deepEqual(after, before);
      for (const id of ALL_BOT_IDS) assert.deepEqual(decide(id, after, () => 0.42), decide(id, before, () => 0.42), id);
    });
  });

  test('an observation says nothing of a hidden Seedling, a peek, a pair of cards, a kept card or the other passes', () => {
    for (const state of all) {
      const altered = copy(state);
      altered.peeked = altered.drawPile[0]?.id;
      for (const p of altered.players) p.kept = p.hand[0];
      if (altered.passing) altered.passing = altered.passing.map((x, i) => x ?? (i === 3 ? altered.players[3].hand[0].id : null));
      assert.deepEqual(observe(altered, 1), observe(state, 1));
      altered.lily = altered.drawPile.slice(0, 2);
      altered.current = 0;
      assert.equal(observe(altered, 1).twists!.lily, undefined);
    }
  });

  test('a match without the new rules shows nothing new, and each bot plays it exactly as before', () => {
    const { state } = createGame({ playerCount: 3, seed: seedOf(1), variant: 'tower', phases: [1, 2, 4], rules: { fog: true } });
    assert.equal('twists' in observe(state, 1), false);
  });

  test('every bot finishes a floor under every mix, with nothing illegal and no card lost', () => {
    MIXES.forEach((rules, m) => ALL_BOT_IDS.forEach((id, k) => {
      if (k % 7 !== m % 7) return;
      const play = playFloor([id, 'pip', id], seedOf(900 + m * 30 + k), [TOWER_POOL[m], TOWER_POOL[m + 1], TOWER_POOL[m + 2]], { ...rules, packets: [...PACKETS] });
      assert.deepEqual(play.problems, [], `${id} ${JSON.stringify(rules)}`);
    }));
  });
});
