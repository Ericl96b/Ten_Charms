// Plays the new Tower's floors headlessly, checking after every move that no card is lost or doubled.
import { decide, type BotId } from '../bots/profiles.ts';
import { PRIZE_IDS, cardPoints, createDeck } from '../engine/cards.ts';
import { createGame, medallionReady, nextRound, step } from '../engine/game.ts';
import { observe } from '../engine/observation.ts';
import { createRng } from '../engine/rng.ts';
import type { Action, ActiveMedallion, Card, GameEvent, GameState, MatchRules } from '../engine/types.ts';

/** Every card that should be in play is somewhere, exactly once. Returns what's wrong, or null. */
export function auditCards(state: GameState): string | null {
  const over = state.stage === 'roundOver' || state.stage === 'matchOver';
  const cards: Card[] = [
    ...state.drawPile, ...state.discardPile, ...(state.stall ?? []), ...(state.lily ?? []),
    ...state.players.flatMap((p) => p.hand), ...state.groups.flatMap((g) => g.cards.map((c) => c.card)),
  ];
  const ids = cards.map((c) => c.id);
  if (new Set(ids).size !== ids.length) return `a card is in two places`;
  // Prize Wilds come and go between rounds, and all the others are always the same deck.
  const deck = new Map(createDeck(state.rules?.packets).map((c) => [c.id, c]));
  const plain = cards.filter((c) => !PRIZE_IDS.includes(c.id));
  if (plain.length !== deck.size) return `${plain.length} cards of ${deck.size}`;
  for (const c of plain) {
    const was = deck.get(c.id);
    if (!was || was.kind !== c.kind) return `card ${c.id} isn't from this deck`;
    if (c.kind === 'num' && was.kind === 'num' && (c.suit !== was.suit || c.alt !== was.alt || (!c.growing && c.num !== was.num))) return `card ${c.id} changed`;
  }
  const loose = [...state.drawPile, ...state.discardPile, ...(state.stall ?? [])];
  if (loose.some((c) => c.kind === 'num' && c.growing && c.num !== 1)) return 'a Seedling kept its height';
  if (cards.length - plain.length > 2 && !over) return 'too many Prize Wilds';
  if (state.prize && ids.includes(state.prize.id)) return 'the Prize Wild is in two places';
  return null;
}

const ACTIVE: readonly ActiveMedallion[] = ['lily', 'carrot', 'spectacles', 'shell'];

/** What seat 0 might do with a medallion now: a plain habit, there to exercise the rules rather than to play well. */
export function medallionMove(state: GameState, rand: () => number): Action | null {
  if (state.current !== 0 || (state.stage !== 'draw' && state.stage !== 'play')) return null;
  for (const id of ACTIVE) {
    if (!medallionReady(state, id) || rand() > 0.35) continue;
    if (id !== 'shell') return { type: 'useMedallion', id };
    const hand = state.players[0].hand;
    const give = hand.find((c) => c.kind === 'magpie' || c.kind === 'reverse' || c.kind === 'skip') ?? hand[Math.floor(rand() * hand.length)];
    return { type: 'useMedallion', id, cardId: give.id };
  }
  return null;
}

export type FloorPlay = { state: GameState; problems: string[]; slowest: number; events: Record<string, number> };

/** One floor's match, bots in every seat. Seat 0 also uses whatever medallions it carries. */
export function playFloor(lineup: readonly BotId[], seed: string, phases: number[], rules: MatchRules, onEvents?: (events: readonly GameEvent[], state: GameState) => void): FloorPlay {
  const { state, events: dealt } = createGame({ playerCount: lineup.length, variant: 'tower', seed, rules, phases });
  const dice = createRng(seed, 0x626f74);
  const rand = () => dice.next() / 0x100000000;
  const problems: string[] = [];
  const events: Record<string, number> = {};
  let slowest = 0;
  const note = (batch: readonly GameEvent[]) => {
    for (const e of batch) events[e.type] = (events[e.type] ?? 0) + 1;
    onEvents?.(batch, state);
    const wrong = auditCards(state);
    if (wrong) problems.push(wrong);
  };
  note(dealt);
  let actions = 0;
  while (state.stage !== 'matchOver' && problems.length === 0) {
    if (state.stage === 'roundOver') {
      actions = 0;
      if (rules.medallions?.includes('acorn') && state.players[0].hand.length > 0) {
        const best = state.players[0].hand.reduce((a, b) => (cardPoints(b) > cardPoints(a) ? b : a));
        const kept = step(state, { type: 'keepCard', cardId: best.id });
        if (!kept.ok) problems.push(kept.reason);
      }
      note(nextRound(state));
      continue;
    }
    if (++actions > 4000 || state.round > 300) { problems.push('stalled'); break; }
    const seat = state.stage === 'pass' ? state.passing!.indexOf(null) : state.current;
    const started = performance.now();
    const action = medallionMove(state, rand) ?? decide(lineup[seat], observe(state, seat), rand);
    slowest = Math.max(slowest, performance.now() - started);
    const result = step(state, action);
    if (!result.ok) { problems.push(`${lineup[seat]}: ${JSON.stringify(action)}: ${result.reason}`); break; }
    events[action.type] = (events[action.type] ?? 0) + 1;
    note(result.events);
  }
  return { state, problems, slowest, events };
}
