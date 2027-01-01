// The classic Tower and Mermaid Cove must play exactly as they always have. These hashes were recorded before any code
// for the new Tower existed: the same seeds must always give the same draws, moves, rounds and results.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, test } from 'node:test';
import type { BotId } from '../../src/bots/profiles.ts';
import { COVE_STOPS } from '../../src/content.ts';
import type { MatchRules, Variant } from '../../src/engine/types.ts';
import { drawAttempt, floorRules } from '../../src/meta/tower.ts';
import { playMatch } from '../../src/sim/driver.ts';

const seedOf = (i: number) => (i * 7919 + 13).toString(16).padStart(32, '5');

function replay(lineup: BotId[], seed: string, variant: Variant, rules: MatchRules, phases?: number[]): string {
  const hash = createHash('sha256');
  const out = playMatch(lineup, seed, variant, rules, phases, (events) => hash.update(JSON.stringify(events)));
  assert.deepEqual(out.illegal, []);
  assert.equal(out.stalled, false);
  hash.update(JSON.stringify({ round: out.rounds, winners: out.winners, scores: out.state.players.map((p) => p.score) }));
  return hash.digest('hex').slice(0, 16);
}

const FLOORS: Record<number, string> = {
  1: '826326e0620dc4e5',
  5: 'c9afa0e984b26625',
  10: '38dfc66a895db0e9',
  15: '2a0c17402474f7a5',
  20: '05a1c5b315e33f15',
  25: 'ef09e51cb29c9c17',
  30: '0bffe505c2e2a5dd',
  31: '382e9419ae5dd227',
  35: '047397c69b9712c3',
  40: '235de7aed9ec04b2',
  45: '6871e0503797c7a8',
  50: '750001a6eaea4326',
  60: 'b31f163795f69001',
  100: '9acd429c862c2ae7',
};
const STOPS: Record<string, string> = {
  c1: 'cca3dc0c5ca31aa8',
  l1: '59a7a250b5872aea',
  l2: '38c7e57d1c0e2e22',
  r1: 'f4d6dbe3bacc4e32',
  r2: '7d794d136b7fb260',
  c2: 'c2b2f93250901b75',
  c3: '7e5b2073746b58ec',
};

describe('the classic Tower and the Cove never change', () => {
  for (const floor of [1, 5, 10, 15, 20, 25, 30, 31, 35, 40, 45, 50, 60, 100]) {
    test(`classic Tower floor ${floor}`, () => {
      const attempt = drawAttempt(seedOf(floor), floor);
      const played = replay(['hoot', ...attempt.lineup], seedOf(floor + 500), 'tower', floorRules(floor, attempt), attempt.phases);
      assert.equal(createHash('sha256').update(JSON.stringify(attempt) + played).digest('hex').slice(0, 16), FLOORS[floor]);
    });
  }
  for (const stop of COVE_STOPS) {
    test(`Cove stop ${stop.id}`, () => {
      const rules: MatchRules = { tide: stop.tide, ...(stop.id === 'c3' ? { current: true as const } : {}) };
      assert.equal(replay(['hoot', ...stop.lineup], seedOf(900 + COVE_STOPS.indexOf(stop)), 'cove', rules), STOPS[stop.id]);
    });
  }
});
