import assert from 'node:assert/strict';
import { createGame } from '../../src/engine/game.ts';
import type { Card, GameState, StepResult, Suit } from '../../src/engine/types.ts';

let nextId = 1000;
export const n = (num: number, suit: Suit = 'rose'): Card => ({ id: nextId++, kind: 'num', num, suit });
export const w = (): Card => ({ id: nextId++, kind: 'wild' });
export const s = (): Card => ({ id: nextId++, kind: 'skip' });

/** A game positioned at the given player's draw step, with hands replaced by the given cards. */
export function table(playerCount: number, hands: Card[][], over: Partial<GameState> = {}): GameState {
  const { state } = createGame({ playerCount, seed: 'ab'.repeat(16) });
  state.players.forEach((p, i) => { p.hand = hands[i] ?? [n(1), n(2)]; p.pendingSkip = false; });
  state.discardPile = [n(9, 'moss')];
  state.drawPile = [n(3, 'honey'), n(4, 'honey'), n(5, 'honey'), n(6, 'honey'), n(7, 'honey')];
  state.current = 0;
  state.stage = 'draw';
  Object.assign(state, over);
  return state;
}

const COVE_BOTS = ['shelby', 'otto', 'coral', 'finn', 'inka', 'barnaby', 'marisol'];

/** Takes off a loaded save only what Mermaid Cove adds to one from before it: an empty Cove, and its players with no matches. */
export function withoutCove(save: Record<string, any>): Record<string, any> {
  const { cove, ...rest } = JSON.parse(JSON.stringify(save)) as Record<string, any>;
  assert.deepEqual(cove, { winOrder: [], stars: {}, bestRounds: {} });
  for (const bot of COVE_BOTS) {
    assert.deepEqual(rest.stats.perBot[bot], { wins: 0, losses: 0 }, bot);
    delete rest.stats.perBot[bot];
  }
  return rest;
}

export function ok(r: StepResult): Extract<StepResult, { ok: true }> {
  if (!r.ok) throw new Error(`Expected success: ${r.reason}`);
  return r;
}
