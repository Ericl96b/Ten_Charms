// The rules engine. All game state changes go through step(); it has no knowledge of presentation.
import { cardPoints, createDeck } from './cards.ts';
import { PHASES, checkGroup, checkHit, matchPhases, placeHit, type PhaseProgress } from './phases.ts';
import { createRng, deriveRoundSeed, newSeed, shuffle } from './rng.ts';
import type { Action, Card, GameEvent, GameState, LaidGroup, MatchRules, PlayerState, RoundResult, StepResult, Variant } from './types.ts';

export type NewGameOptions = { playerCount: number; variant?: Variant; seed?: string; rules?: MatchRules; phases?: number[] };

const HAND_SIZE = 10;
/** The tide turns after this many trips round the table. */
export const TIDE_TRIPS = 2;
/** After this many reshuffles in a row with no lay-down or hit, no one can go out, so the round ends. */
const STALEMATE_RESHUFFLES = 3;

/** The first phase of this match's list that the player hasn't completed. */
export function nextUncompleted(state: PhaseProgress, completed: readonly number[]): number | null {
  for (const p of matchPhases(state)) if (!completed.includes(p)) return p;
  return null;
}

export function isFinished(state: PhaseProgress, player: Pick<PlayerState, 'completed'>): boolean {
  return nextUncompleted(state, player.completed) === null;
}

export function createGame(options: NewGameOptions): { state: GameState; events: GameEvent[] } {
  const n = options.playerCount;
  if (n < 2 || n > 6) throw new Error('A match has 2 to 6 players.');
  const state: GameState = {
    version: 1,
    variant: options.variant ?? 'standard',
    playerCount: n,
    matchSeed: options.seed ?? newSeed(),
    round: 0,
    roundSeed: '',
    reshuffles: 0,
    // Seat 0 is the human; seats run clockwise, so the seat to the human's right is the last one.
    dealer: n - 1,
    current: 0,
    stage: 'draw',
    players: Array.from({ length: n }, () => ({ hand: [], phase: null, completed: [], laidDown: false, pendingSkip: false, score: 0 })),
    drawPile: [],
    discardPile: [],
    groups: [],
    nextGroupId: 1,
    history: [],
    lastRound: null,
    winners: [],
    sharedWin: false,
  };
  if (options.rules) state.rules = { ...options.rules };
  if (options.phases) {
    if (options.phases.length === 0 || new Set(options.phases).size !== options.phases.length || options.phases.some((p) => !PHASES[p])) {
      throw new Error('A match list needs distinct, known phases.');
    }
    state.phases = options.phases.slice();
  }
  if (state.variant === 'tower' && !state.phases) throw new Error('A Tower floor needs its list.');
  const events: GameEvent[] = [];
  startRound(state, events);
  return { state, events };
}

function startRound(state: GameState, events: GameEvent[]): void {
  state.round += 1;
  if (state.round > 1) state.dealer = (state.dealer + 1) % state.playerCount;
  state.roundSeed = deriveRoundSeed(state.matchSeed, state.round);
  state.reshuffles = 0;
  if (state.quietReshuffles !== undefined) state.quietReshuffles = 0;
  state.groups = [];
  state.history = [];
  state.layCount = 0;
  delete state.passing;
  // One more than a full tide, since the first turn's tick takes it off.
  if (state.rules?.tide) state.tide = { high: state.rules.tide === 'high', left: state.playerCount * TIDE_TRIPS + 1 };
  // Read the match's list once, before anyone's phase moves on: a match begun on the retired Moonlit list keeps it.
  const list = { variant: state.variant, phases: state.phases, players: state.players.map((p) => ({ phase: p.phase, completed: p.completed.slice() })) };
  const deck = shuffle(createDeck(), createRng(state.roundSeed, 0));
  for (const p of state.players) {
    p.hand = deck.splice(0, HAND_SIZE);
    p.dealt = p.hand.slice();
    p.turns = 0;
    delete p.laidTurn;
    delete p.laidOrder;
    p.laidDown = false;
    p.pendingSkip = false;
    p.phase = state.variant === 'choose' ? null : nextUncompleted(list, p.completed);
  }
  const top = deck.shift()!;
  state.drawPile = deck;
  state.discardPile = [top];
  state.history.push({ kind: 'discard', seat: -1, card: top });
  state.current = (state.dealer + 1) % state.playerCount;
  const startSkip = top.kind === 'skip';
  if (startSkip) state.players[state.current].pendingSkip = true;
  events.push({ type: 'roundStart', round: state.round, dealer: state.dealer, first: state.current, seed: state.roundSeed, startSkip });
  if (state.variant === 'choose') {
    state.stage = 'choose';
  } else {
    beginTurn(state, events);
  }
}

/** Counts one turn off the tide, and turns it when its time is up. True if the Current now waits for everyone's card. */
function tickTide(state: GameState, events: GameEvent[]): boolean {
  const { tide } = state;
  if (!tide) return false;
  tide.left -= 1;
  if (tide.left > 0) return false;
  tide.high = !tide.high;
  tide.left = state.playerCount * TIDE_TRIPS;
  state.history.push({ kind: 'tide', high: tide.high });
  events.push({ type: 'tide', high: tide.high });
  if (!tide.high || !state.rules?.current) return false;
  state.stage = 'pass';
  state.passing = state.players.map(() => null);
  events.push({ type: 'passStart' });
  return true;
}

/** Uses up the current player's pending skip, if there is one, and moves on to the next player. */
function takeSkip(state: GameState, events: GameEvent[]): boolean {
  if (!state.players[state.current].pendingSkip) return false;
  state.players[state.current].pendingSkip = false;
  events.push({ type: 'turnSkipped', seat: state.current });
  state.current = (state.current + 1) % state.playerCount;
  return true;
}

/** Starts the current player's turn, using up any pending skips along the way. */
function beginTurn(state: GameState, events: GameEvent[]): void {
  do {
    if (tickTide(state, events)) return;
  } while (takeSkip(state, events));
  openTurn(state, events);
}

/** Every card is chosen: they all move at once, and the turn that was about to start goes ahead. */
function finishPass(state: GameState, events: GameEvent[]): void {
  const n = state.playerCount;
  const moves = state.passing!.map((id, from) => ({ from, to: (from + 1) % n, card: state.players[from].hand.find((c) => c.id === id)! }));
  for (const m of moves) state.players[m.from].hand = state.players[m.from].hand.filter((c) => c.id !== m.card.id);
  for (const m of moves) state.players[m.to].hand.push(m.card);
  delete state.passing;
  state.history.push({ kind: 'current' });
  events.push({ type: 'passed', moves });
  if (takeSkip(state, events)) beginTurn(state, events);
  else openTurn(state, events);
}

function openTurn(state: GameState, events: GameEvent[]): void {
  state.stage = 'draw';
  const mover = state.players[state.current];
  mover.turns = (mover.turns ?? 0) + 1;
  events.push({ type: 'turnStart', seat: state.current });
  prepareDraw(state, events);
  if ((state.quietReshuffles ?? 0) >= STALEMATE_RESHUFFLES) {
    events.push({ type: 'stalemate' });
    endRound(state, -1, events);
  }
}

/** Refills an empty draw pile, and moves on if there is truly nothing to draw. */
function prepareDraw(state: GameState, events: GameEvent[]): void {
  if (state.drawPile.length === 0) reshuffle(state, events);
  const top = state.discardPile[state.discardPile.length - 1];
  if (state.drawPile.length === 0 && (!top || top.kind === 'skip')) {
    state.stage = 'play';
    events.push({ type: 'noDraw', seat: state.current });
  }
}

function reshuffle(state: GameState, events: GameEvent[]): void {
  if (state.discardPile.length <= 1) return;
  const top = state.discardPile.pop()!;
  state.reshuffles += 1;
  state.quietReshuffles = (state.quietReshuffles ?? 0) + 1;
  state.drawPile = shuffle(state.discardPile, createRng(state.roundSeed, state.reshuffles));
  state.discardPile = [top];
  state.history.push({ kind: 'reshuffle' });
  events.push({ type: 'reshuffle', count: state.drawPile.length });
}

/** The discards the current player could take now. With the Tide, two at low tide; at high tide, none while there is a draw pile. */
export function openDiscards(state: GameState): { source: 'discard' | 'under'; card: Card }[] {
  const pile = state.discardPile;
  const at = (back: number, source: 'discard' | 'under') => {
    const card = pile[pile.length - back];
    return card && card.kind !== 'skip' ? [{ source, card }] : [];
  };
  if (!state.tide) return at(1, 'discard');
  if (state.tide.high) return state.drawPile.length > 0 ? [] : at(1, 'discard');
  return [...at(1, 'discard'), ...at(2, 'under')];
}

export function eligibleSkipTargets(state: GameState, seat: number): number[] {
  const out: number[] = [];
  for (let i = 1; i < state.playerCount; i++) {
    const s = (seat + i) % state.playerCount;
    if (!state.players[s].pendingSkip) out.push(s);
  }
  return out;
}

export function step(state: GameState, action: Action): StepResult {
  const fail = (reason: string): StepResult => ({ ok: false, reason });
  const events: GameEvent[] = [];
  const seat = state.current;
  const player = state.players[seat];

  switch (action.type) {
    case 'choosePhase': {
      if (state.stage !== 'choose') return fail('Phases are chosen at the start of a round.');
      const chooser = state.players[action.seat];
      if (!chooser) return fail('No such player.');
      if (chooser.phase !== null) return fail('That player has already chosen.');
      if (!matchPhases(state).includes(action.phase) || chooser.completed.includes(action.phase)) {
        return fail('That phase is already complete.');
      }
      chooser.phase = action.phase;
      events.push({ type: 'phaseChosen', seat: action.seat });
      if (state.players.every((p) => p.phase !== null)) beginTurn(state, events);
      return { ok: true, events };
    }

    case 'draw': {
      if (state.stage !== 'draw') return fail(state.stage === 'play' ? 'You already drew this turn.' : 'It isn\'t time to draw.');
      if (action.source !== 'pile') {
        if (state.tide?.high && state.drawPile.length > 0) return fail('High tide! The discards are under water.');
        const under = action.source === 'under';
        if (under && !state.tide) return fail('Only the top discard can be taken.');
        const at = state.discardPile.length - (under ? 2 : 1);
        const top = state.discardPile[at];
        if (!top) return fail(under ? "There's no second discard." : 'The discard pile is empty.');
        if (top.kind === 'skip') return fail("Skips can't be picked up.");
        state.discardPile.splice(at, 1);
        player.hand.push(top);
        state.history.push({ kind: 'pickup', seat, card: top });
        for (let i = state.history.length - 1; i >= 0; i--) {
          const h = state.history[i];
          if (h.kind === 'discard' && h.card.id === top.id && h.pickedUpBy === undefined) { h.pickedUpBy = seat; break; }
        }
        events.push({ type: 'draw', seat, source: action.source, card: top });
      } else {
        if (state.drawPile.length === 0) return fail('The draw pile is empty.');
        const passed = state.discardPile[state.discardPile.length - 1] ?? null;
        const card = state.drawPile.shift()!;
        player.hand.push(card);
        state.history.push({ kind: 'pass', seat, card: passed });
        events.push({ type: 'draw', seat, source: 'pile', card });
      }
      state.stage = 'play';
      return { ok: true, events };
    }

    case 'pass': {
      if (state.stage !== 'pass' || !state.passing) return fail("The Current isn't running.");
      const giver = state.players[action.seat];
      if (!giver) return fail('No such player.');
      if (state.passing[action.seat] !== null) return fail('That player has already chosen.');
      if (!giver.hand.some((c) => c.id === action.cardId)) return fail("That card isn't in your hand.");
      state.passing[action.seat] = action.cardId;
      if (state.passing.every((id) => id !== null)) finishPass(state, events);
      return { ok: true, events };
    }

    case 'layDown': {
      if (state.stage === 'draw') return fail('You need to draw first.');
      if (state.stage !== 'play') return fail("It isn't time to lay down.");
      if (player.laidDown) return fail('Your phase is already down.');
      const phase = player.phase!;
      const reqs = PHASES[phase];
      if (action.groups.length !== reqs.length) return fail('Lay down every group at once.');
      const seen = new Set<number>();
      const checked = [];
      for (let i = 0; i < reqs.length; i++) {
        const plan = action.groups[i];
        const cards: Card[] = [];
        for (const id of plan.cardIds) {
          const c = player.hand.find((x) => x.id === id);
          if (!c) return fail("That card isn't in your hand.");
          if (seen.has(id)) return fail('A card can only be in one group.');
          seen.add(id);
          cards.push(c);
        }
        const check = checkGroup(reqs[i], cards, plan.runStart);
        if (!check.ok) return fail(check.reason || 'That group is not complete yet.');
        checked.push(check);
      }
      const groupIds: number[] = [];
      let wilds = 0;
      for (let i = 0; i < reqs.length; i++) {
        const c = checked[i];
        const group: LaidGroup = { id: state.nextGroupId++, owner: seat, type: reqs[i].type, cards: c.cards };
        if (c.num !== undefined) group.num = c.num;
        if (c.suit !== undefined) group.suit = c.suit;
        wilds += c.cards.filter((p) => p.card.kind === 'wild').length;
        state.groups.push(group);
        groupIds.push(group.id);
      }
      player.hand = player.hand.filter((c) => !seen.has(c.id));
      player.laidDown = true;
      player.laidTurn = player.turns ?? 0;
      state.layCount = (state.layCount ?? 0) + 1;
      player.laidOrder = state.layCount;
      if (state.quietReshuffles) state.quietReshuffles = 0;
      events.push({ type: 'layDown', seat, phase, groupIds, wilds });
      if (player.hand.length === 0) goOut(state, seat, 'hit', events);
      return { ok: true, events };
    }

    case 'hit': {
      if (state.stage === 'draw') return fail('You need to draw first.');
      if (state.stage !== 'play') return fail("It isn't time to hit.");
      if (!player.laidDown) return fail('Lay down your phase before hitting.');
      const card = player.hand.find((c) => c.id === action.cardId);
      if (!card) return fail("That card isn't in your hand.");
      const group = state.groups.find((g) => g.id === action.groupId);
      if (!group) return fail("That group isn't on the table.");
      const crown = state.rules?.crownSeat;
      if (crown !== undefined && group.owner === crown && seat !== crown) return fail(`No one can add to ${state.rules?.crownName ?? 'these'}'s groups.`);
      const check = checkHit(group, card);
      if (!check.ok) return fail(check.reason);
      let end = action.end;
      if (group.type === 'run' || group.type === 'colorRun') {
        const name = group.type === 'run' ? 'Runs' : 'Color runs';
        if (end === undefined) end = check.ends[0];
        if (!check.ends.includes(end)) return fail(end === 'high' ? `${name} can't go past 12.` : `${name} can't go below 1.`);
      }
      placeHit(group, card, end);
      if (state.quietReshuffles) state.quietReshuffles = 0;
      player.hand = player.hand.filter((c) => c.id !== card.id);
      events.push({ type: 'hit', seat, card, groupId: group.id, end });
      if (player.hand.length === 0) goOut(state, seat, 'hit', events);
      return { ok: true, events };
    }

    case 'discard': {
      if (state.stage === 'draw') return fail('You need to draw first.');
      if (state.stage !== 'play') return fail("It isn't time to discard.");
      const card = player.hand.find((c) => c.id === action.cardId);
      if (!card) return fail("That card isn't in your hand.");
      const last = player.hand.length === 1;
      let target: number | undefined;
      let noTarget = false;
      if (card.kind === 'skip' && !last) {
        const eligible = eligibleSkipTargets(state, seat);
        if (eligible.length === 0) {
          noTarget = true;
        } else {
          if (action.target === undefined) return fail('Choose who to skip.');
          if (action.target === seat) return fail("You can't skip yourself.");
          if (!eligible.includes(action.target)) return fail('That player is already being skipped.');
          target = action.target;
        }
      }
      player.hand = player.hand.filter((c) => c.id !== card.id);
      state.discardPile.push(card);
      state.history.push({ kind: 'discard', seat, card });
      events.push({ type: 'discard', seat, card });
      if (last) {
        goOut(state, seat, 'discard', events);
        return { ok: true, events };
      }
      if (noTarget) events.push({ type: 'skipNoTarget', seat });
      if (target !== undefined) {
        const t = state.players[target];
        t.pendingSkip = true;
        events.push({ type: 'skipPlayed', seat, target, targetCards: t.hand.length, targetLaidDown: t.laidDown });
      }
      state.current = (seat + 1) % state.playerCount;
      beginTurn(state, events);
      return { ok: true, events };
    }
  }
}

function goOut(state: GameState, seat: number, by: 'discard' | 'hit', events: GameEvent[]): void {
  events.push({ type: 'goOut', seat, by });
  endRound(state, seat, events);
}

/** Scores the round. `seat` went out, or is -1 when no one could. */
function endRound(state: GameState, seat: number, events: GameEvent[]): void {
  const phasesBefore = state.players.map((p) => p.phase);
  const advanced = state.players.map((p) => p.laidDown);
  const hands = state.players.map((p) => p.hand.slice());
  const points = hands.map((h) => h.reduce((n, c) => n + cardPoints(c), 0));
  state.players.forEach((p, i) => {
    p.score += points[i];
    if (p.laidDown && p.phase !== null) p.completed.push(p.phase);
  });
  const result: RoundResult = {
    round: state.round,
    seed: state.roundSeed,
    wentOut: seat,
    hands,
    points,
    phasesBefore,
    advanced,
    totals: state.players.map((p) => p.score),
    history: state.history.slice(),
  };
  state.lastRound = result;
  state.stage = 'roundOver';
  events.push({ type: 'roundEnd', result });

  const finishers: number[] = [];
  state.players.forEach((p, i) => { if (advanced[i] && isFinished(state, p)) finishers.push(i); });
  if (finishers.length > 0) {
    const low = Math.min(...finishers.map((i) => state.players[i].score));
    let winners = finishers.filter((i) => state.players[i].score === low);
    if (winners.length > 1 && winners.includes(seat)) winners = [seat];
    state.winners = winners;
    state.sharedWin = winners.length > 1;
    state.stage = 'matchOver';
    events.push({ type: 'matchEnd', winners, shared: state.sharedWin });
  }
}

/** Moves from the end of one round to the deal of the next. */
export function nextRound(state: GameState): GameEvent[] {
  if (state.stage !== 'roundOver') throw new Error('The round is not over.');
  const events: GameEvent[] = [];
  startRound(state, events);
  return events;
}
