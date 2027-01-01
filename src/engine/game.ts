// The rules engine. All game state changes go through step(); it has no knowledge of presentation.
import { PRIZE_IDS, cardPoints, createDeck, isPlain, replanted } from './cards.ts';
import { PHASES, checkGroup, checkHit, matchPhases, phaseFor, placeHit, swapsFor, type PhaseProgress } from './phases.ts';
import { createRng, deriveRoundSeed, newSeed, shuffle } from './rng.ts';
import { SUITS, type Action, type Card, type GameEvent, type GameState, type LaidGroup, type MatchRules, type MedallionId, type PlayerState, type RoundResult, type StepResult, type Variant } from './types.ts';

export type NewGameOptions = { playerCount: number; variant?: Variant; seed?: string; rules?: MatchRules; phases?: number[] };

const HAND_SIZE = 10;
/** The tide turns after this many trips round the table. */
export const TIDE_TRIPS = 2;
/** After this many reshuffles in a row with no lay-down or hit, no one can go out, so the round ends. */
const STALEMATE_RESHUFFLES = 3;
/** The cards face up in the Market Stall. */
export const STALL_SIZE = 3;
/** How far back into the discards a Magpie reaches. */
export const MAGPIE_REACH = 5;
/** The awake seat's turns from one double turn to the next. */
export const COCOA_TURNS = 3;
/** The shuffler's own streams for a match's flowers and a round's veil, apart from the deck (0) and reshuffles (1 up). */
const FLOWER_STREAM = 0x666c6f77;
const VEIL_STREAM = 0x7665696c;

/** Whoever plays after this seat. Clockwise, unless a Reverse has turned the table. */
export function nextSeat(state: Pick<GameState, 'dir' | 'playerCount'>, seat: number): number {
  return (seat + (state.dir ?? 1) + state.playerCount) % state.playerCount;
}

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
  // Cards set aside last round start in their holder's hand, with that many fewer dealt.
  const aside = state.players.map((p) => [p.prizeWild, p.kept].filter((c) => c !== undefined));
  const asideIds = new Set(aside.flat().map((c) => c.id));
  const deck = shuffle(createDeck(state.rules?.packets), createRng(state.roundSeed, 0));
  for (const c of aside.flat()) { const at = deck.findIndex((x) => x.id === c.id); if (at >= 0) deck.splice(at, 1); }
  if (state.rules?.openBook) state.openIds = [];
  for (const [seat, p] of state.players.entries()) {
    const dealt = deck.splice(0, HAND_SIZE - aside[seat].length);
    if (state.openIds) state.openIds[seat] = dealt.slice(0, 2).map((c) => c.id);
    p.hand = [...aside[seat], ...dealt];
    delete p.prizeWild;
    delete p.kept;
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
  setTable(state, asideIds);
  state.current = nextSeat(state, state.dealer);
  const startSkip = top.kind === 'skip';
  if (startSkip) state.players[state.current].pendingSkip = true;
  events.push({ type: 'roundStart', round: state.round, dealer: state.dealer, first: state.current, seed: state.roundSeed, startSkip });
  if (state.variant === 'choose') {
    state.stage = 'choose';
    return;
  }
  if (state.stall) events.push({ type: 'stall', cards: state.stall.slice() });
  if (state.rules?.gift) {
    state.gifting = true;
    openPass(state, events);
  } else {
    beginTurn(state, events);
  }
}

/** Sets out whatever this match's rules put on the table at the start of a round. */
function setTable(state: GameState, asideIds: ReadonlySet<number>): void {
  const { rules } = state;
  delete state.lily;
  delete state.peeked;
  delete state.swapped;
  delete state.extraTurn;
  if (!rules) return;
  if (rules.packets?.includes('reverse')) state.dir = 1;
  if (rules.flower) {
    const order = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], createRng(state.matchSeed, FLOWER_STREAM));
    state.flowerNum = order[(state.round - 1) % order.length];
  }
  if (rules.veil) state.veilSuit = SUITS[createRng(state.roundSeed, VEIL_STREAM).below(SUITS.length)];
  if (rules.prize) state.prize = { id: PRIZE_IDS.find((id) => !asideIds.has(id))!, kind: 'wild' };
  if (rules.market) state.stall = state.drawPile.splice(0, STALL_SIZE);
  if (rules.awakeSeat !== undefined) state.cocoa = COCOA_TURNS;
  if (rules.medallions) state.used = [];
}

/** Everyone now chooses a card to pass: for the Current, or for a Parting Gift. */
function openPass(state: GameState, events: GameEvent[]): void {
  state.stage = 'pass';
  state.passing = state.players.map(() => null);
  events.push({ type: 'passStart', ...(state.gifting ? { gift: true as const } : {}) });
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
  openPass(state, events);
  return true;
}

/** Uses up the current player's pending skip, if there is one, and moves on to the next player. */
function takeSkip(state: GameState, events: GameEvent[]): boolean {
  if (!state.players[state.current].pendingSkip) return false;
  state.players[state.current].pendingSkip = false;
  events.push({ type: 'turnSkipped', seat: state.current });
  state.current = nextSeat(state, state.current);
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
  const moves = state.passing!.map((id, from) => ({ from, to: nextSeat(state, from), card: state.players[from].hand.find((c) => c.id === id)! }));
  for (const m of moves) state.players[m.from].hand = state.players[m.from].hand.filter((c) => c.id !== m.card.id);
  for (const m of moves) state.players[m.to].hand.push(m.card);
  delete state.passing;
  if (state.gifting) {
    delete state.gifting;
    state.history.push({ kind: 'gift' });
    events.push({ type: 'passed', moves, gift: true });
    beginTurn(state, events);
    return;
  }
  state.history.push({ kind: 'current' });
  events.push({ type: 'passed', moves });
  if (takeSkip(state, events)) beginTurn(state, events);
  else openTurn(state, events);
}

function openTurn(state: GameState, events: GameEvent[]): void {
  state.stage = 'draw';
  const mover = state.players[state.current];
  mover.turns = (mover.turns ?? 0) + 1;
  delete state.swapped;
  events.push({ type: 'turnStart', seat: state.current });
  growSeedlings(state, events);
  prepareDraw(state, events);
  if ((state.quietReshuffles ?? 0) >= STALEMATE_RESHUFFLES) {
    events.push({ type: 'stalemate' });
    endRound(state, -1, events);
  }
}

/** Seedlings grow by one at the start of their holder's turn. Each is a new card object, so nothing seen earlier changes. */
function growSeedlings(state: GameState, events: GameEvent[]): void {
  const mover = state.players[state.current];
  const ready = (c: Card) => c.kind === 'num' && c.growing === true && c.num < 12;
  if (!mover.hand.some(ready)) return;
  const grown: Card[] = [];
  mover.hand = mover.hand.map((c) => {
    if (c.kind !== 'num' || !ready(c)) return c;
    const next = { ...c, num: c.num + 1 };
    grown.push(next);
    return next;
  });
  events.push({ type: 'grow', seat: state.current, cards: grown });
}

/** Refills an empty draw pile, and moves on if there is truly nothing to draw. */
function prepareDraw(state: GameState, events: GameEvent[]): void {
  if (state.drawPile.length === 0) reshuffle(state, events);
  if (state.stall) fillStall(state, events);
  const top = state.discardPile[state.discardPile.length - 1];
  const nothing = state.stall ? openStall(state).length === 0 : !top || !canTake(state, top);
  if (state.drawPile.length === 0 && nothing) {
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

/** Tops the Market Stall up to three while the draw pile lasts. */
function fillStall(state: GameState, events: GameEvent[]): void {
  const stall = state.stall!;
  if (stall.length >= STALL_SIZE || state.drawPile.length === 0) return;
  stall.push(...state.drawPile.splice(0, STALL_SIZE - stall.length));
  events.push({ type: 'stall', cards: stall.slice() });
}

/** Whether the Moth Veil lies on this card. */
export function isVeiled(state: Pick<GameState, 'veilSuit'>, card: Card): boolean {
  return state.veilSuit !== undefined && card.kind === 'num' && card.suit === state.veilSuit;
}

/** Whether a card may leave the discards: a number card or a Wild, with no moths on it. */
export function canTake(state: Pick<GameState, 'veilSuit'>, card: Card): boolean {
  return isPlain(card) && !isVeiled(state, card);
}

/** The stall cards the current player could take now. Like the discards, it's under water at high tide. */
export function openStall(state: GameState): Card[] {
  if (!state.stall || (state.tide?.high && state.drawPile.length > 0)) return [];
  return state.stall.filter((c) => !isVeiled(state, c));
}

/** The discards a Magpie could fetch now. Only the Moth Veil can stop it. */
export function magpieChoices(state: GameState): Card[] {
  return state.discardPile.slice(-MAGPIE_REACH).filter((c) => canTake(state, c));
}

/** Seat 0's own last discard, if it's still in the pile and the Carrot could fetch it. */
export function carrotCard(state: GameState): Card | null {
  for (let i = state.history.length - 1; i >= 0; i--) {
    const h = state.history[i];
    if (h.kind !== 'discard' || h.seat !== 0) continue;
    const card = h.pickedUpBy === undefined ? state.discardPile.find((c) => c.id === h.card.id) : undefined;
    return card && canTake(state, card) ? card : null;
  }
  return null;
}

/** Whether seat 0 carries this medallion and, if it works once a round, still has it this round. */
export function hasMedallion(state: GameState, id: MedallionId): boolean {
  return (state.rules?.medallions?.includes(id) ?? false) && !(state.used?.includes(id) ?? false);
}

/** Whether seat 0 could use this medallion right now. */
export function medallionReady(state: GameState, id: MedallionId): boolean {
  if (!hasMedallion(state, id) || state.current !== 0 || state.lily) return false;
  if (id === 'shell') return (state.stage === 'draw' || state.stage === 'play') && state.drawPile.length > 0;
  if (state.stage !== 'draw') return false;
  if (id === 'carrot') return carrotCard(state) !== null;
  if (id === 'spectacles') return state.drawPile.length > 0;
  return id === 'lily' && state.drawPile.length >= 2;
}

/** The discards the current player could take now. With the Tide, two at low tide; at high tide, none while there is a draw pile. */
export function openDiscards(state: GameState): { source: 'discard' | 'under'; card: Card }[] {
  const pile = state.discardPile;
  const at = (back: number, source: 'discard' | 'under') => {
    const card = pile[pile.length - back];
    return card && canTake(state, card) ? [{ source, card }] : [];
  };
  if (state.stall) return [];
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

/** Takes a card out of the discards and into a hand, as everyone sees. */
function fetchDiscard(state: GameState, seat: number, at: number): Card {
  const [card] = state.discardPile.splice(at, 1);
  state.players[seat].hand.push(card);
  state.history.push({ kind: 'pickup', seat, card });
  for (let i = state.history.length - 1; i >= 0; i--) {
    const h = state.history[i];
    if (h.kind === 'discard' && h.card.id === card.id && h.pickedUpBy === undefined) { h.pickedUpBy = seat; break; }
  }
  return card;
}

/** Puts the top of the draw pile into a hand, as a draw everyone sees only from behind. */
function keepDrawn(state: GameState, seat: number, card: Card, events: GameEvent[]): void {
  const passed = state.stall ? null : state.discardPile[state.discardPile.length - 1] ?? null;
  state.players[seat].hand.push(card);
  state.history.push({ kind: 'pass', seat, card: passed });
  events.push({ type: 'draw', seat, source: 'pile', card });
}

export function step(state: GameState, action: Action): StepResult {
  const result = take(state, action);
  // A face-up card stays face up only for as long as it's in the hand it was dealt to.
  if (result.ok && state.openIds && state.stage !== 'roundOver' && state.stage !== 'matchOver') {
    state.openIds = state.openIds.map((ids, seat) => ids.filter((id) => state.players[seat].hand.some((c) => c.id === id)));
  }
  return result;
}

const cantPickUp: Partial<Record<Card['kind'], string>> = { skip: "Skips can't be picked up.", reverse: "Reverses can't be picked up.", magpie: "Magpies can't be picked up." };
const VEILED = 'Moths are resting on that color.';

function take(state: GameState, action: Action): StepResult {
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
      if (state.lily) return fail('Choose one of the two cards first.');
      delete state.peeked;
      if (action.source === 'stall') {
        const at = state.stall?.findIndex((c) => c.id === action.cardId) ?? -1;
        if (!state.stall || at < 0) return fail("That card isn't in the stall.");
        if (state.tide?.high && state.drawPile.length > 0) return fail('High tide! The stall is under water.');
        const card = state.stall[at];
        if (isVeiled(state, card)) return fail(VEILED);
        const refill = state.drawPile.shift();
        if (refill) state.stall[at] = refill;
        else state.stall.splice(at, 1);
        player.hand.push(card);
        state.history.push({ kind: 'pickup', seat, card });
        events.push({ type: 'draw', seat, source: 'stall', card });
      } else if (action.source !== 'pile') {
        if (state.stall) return fail("The discards can't be drawn while the stall is open.");
        if (state.tide?.high && state.drawPile.length > 0) return fail('High tide! The discards are under water.');
        const under = action.source === 'under';
        if (under && !state.tide) return fail('Only the top discard can be taken.');
        const at = state.discardPile.length - (under ? 2 : 1);
        const top = state.discardPile[at];
        if (!top) return fail(under ? "There's no second discard." : 'The discard pile is empty.');
        if (!isPlain(top)) return fail(cantPickUp[top.kind]!);
        if (isVeiled(state, top)) return fail(VEILED);
        fetchDiscard(state, seat, at);
        events.push({ type: 'draw', seat, source: action.source, card: top });
      } else {
        if (state.drawPile.length === 0) return fail('The draw pile is empty.');
        keepDrawn(state, seat, state.drawPile.shift()!, events);
      }
      state.stage = 'play';
      return { ok: true, events };
    }

    case 'magpie': {
      if (state.stage !== 'draw') return fail('A Magpie is used instead of drawing.');
      if (state.lily) return fail('Choose one of the two cards first.');
      const magpie = player.hand.find((c) => c.id === action.cardId);
      if (!magpie || magpie.kind !== 'magpie') return fail("That isn't a Magpie in your hand.");
      const at = state.discardPile.findIndex((c, i) => c.id === action.takeId && i >= state.discardPile.length - MAGPIE_REACH);
      if (at < 0) return fail(`A Magpie only reaches the last ${MAGPIE_REACH} discards.`);
      const card = state.discardPile[at];
      if (!isPlain(card)) return fail('A Magpie only fetches number cards and Wilds.');
      if (isVeiled(state, card)) return fail(VEILED);
      delete state.peeked;
      player.hand = player.hand.filter((c) => c.id !== magpie.id);
      state.history.push({ kind: 'magpie', seat, card: magpie });
      fetchDiscard(state, seat, at);
      state.discardPile.unshift(magpie);
      events.push({ type: 'magpie', seat, magpie, card });
      state.stage = 'play';
      return { ok: true, events };
    }

    case 'swapWild': {
      if (!state.rules?.swap) return fail("Laid-down Wilds can't be taken here.");
      if (state.stage === 'draw') return fail('You need to draw first.');
      if (state.stage !== 'play') return fail("It isn't time to swap.");
      if (state.swapped) return fail('You can swap for one Wild each turn.');
      const card = player.hand.find((c) => c.id === action.cardId);
      if (!card) return fail("That card isn't in your hand.");
      const group = state.groups.find((g) => g.id === action.groupId);
      const placed = group?.cards.find((p) => p.card.id === action.wildId && p.card.kind === 'wild');
      if (!group || !placed) return fail("That Wild isn't on the table.");
      if (!swapsFor(group, card).includes(action.wildId)) return fail('You need the exact card that Wild stands for.');
      const wild = placed.card;
      placed.card = card;
      player.hand = player.hand.map((c) => (c.id === card.id ? wild : c));
      state.swapped = true;
      state.history.push({ kind: 'swap', seat, card, wild });
      events.push({ type: 'swap', seat, card, wild, groupId: group.id });
      return { ok: true, events };
    }

    case 'useMedallion': {
      if (seat !== 0 || !hasMedallion(state, action.id)) return fail("That medallion isn't ready.");
      if (!medallionReady(state, action.id)) return fail("That medallion can't be used right now.");
      const shown: Card[] = [];
      if (action.id === 'carrot') {
        const back = carrotCard(state)!;
        fetchDiscard(state, 0, state.discardPile.findIndex((c) => c.id === back.id));
        delete state.peeked;
        state.stage = 'play';
        shown.push(back);
      } else if (action.id === 'spectacles') {
        state.peeked = state.drawPile[0].id;
        shown.push(state.drawPile[0]);
      } else if (action.id === 'lily') {
        delete state.peeked;
        state.lily = state.drawPile.splice(0, 2);
        shown.push(...state.lily);
      } else {
        const give = player.hand.find((c) => c.id === action.cardId);
        if (!give) return fail('Choose a card to trade away.');
        const got = state.drawPile.shift()!;
        delete state.peeked;
        state.drawPile.push(replanted(give));
        player.hand = player.hand.map((c) => (c.id === give.id ? got : c));
        shown.push(got);
      }
      state.used!.push(action.id);
      events.push({ type: 'medallion', id: action.id, cards: shown });
      return { ok: true, events };
    }

    case 'lilyPick': {
      const pair = state.lily;
      const card = pair?.find((c) => c.id === action.cardId);
      if (!pair || !card) return fail("That card isn't one of the two.");
      delete state.lily;
      state.drawPile.push(...pair.filter((c) => c !== card).map(replanted));
      keepDrawn(state, seat, card, events);
      state.stage = 'play';
      return { ok: true, events };
    }

    case 'keepCard': {
      if (state.stage !== 'roundOver') return fail('A card can be kept between rounds.');
      if (!state.rules?.medallions?.includes('acorn')) return fail('You need the Acorn to keep a card.');
      const me = state.players[0];
      if (action.cardId === null) { delete me.kept; return { ok: true, events }; }
      const card = me.hand.find((c) => c.id === action.cardId);
      if (!card) return fail("That card isn't in your hand.");
      me.kept = card;
      return { ok: true, events };
    }

    case 'pass': {
      if (state.stage !== 'pass' || !state.passing) return fail("No one is passing cards now.");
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
      const reqs = PHASES[phaseFor(state.rules, seat, phase)];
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
        const check = checkGroup(reqs[i], cards, plan.runStart, state.flowerNum);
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
      if (state.prize) {
        player.prizeWild = state.prize;
        state.prize = null;
        events.push({ type: 'prizeWon', seat, card: player.prizeWild });
      }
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
      const check = checkHit(group, card, state.flowerNum);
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
      const held = player.hand.find((c) => c.id === action.cardId);
      if (!held) return fail("That card isn't in your hand.");
      const card = replanted(held);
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
        const missed = target === 0 && hasMedallion(state, 'thimble');
        if (missed) state.used!.push('thimble');
        else t.pendingSkip = true;
        events.push({ type: 'skipPlayed', seat, target, targetCards: t.hand.length, targetLaidDown: t.laidDown, ...(missed ? { missed: true as const } : {}) });
        if (missed) events.push({ type: 'medallion', id: 'thimble' });
      }
      // With two at the table a Reverse comes straight back, so the same player simply goes on.
      let again = false;
      if (card.kind === 'reverse') {
        state.dir = state.dir === -1 ? 1 : -1;
        again = state.playerCount === 2;
        events.push({ type: 'reverse', seat, dir: state.dir });
      }
      if (!again && seat === state.rules?.awakeSeat) {
        if (state.extraTurn) {
          delete state.extraTurn;
        } else {
          state.cocoa = (state.cocoa ?? COCOA_TURNS) - 1;
          if (state.cocoa === 0) {
            state.cocoa = COCOA_TURNS;
            state.extraTurn = true;
            again = true;
            events.push({ type: 'cocoa', seat });
          }
        }
      }
      if (!again) state.current = nextSeat(state, seat);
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
  if (hasMedallion(state, 'bubble')) points[0] = Math.ceil(points[0] / 2);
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

/**
 * Everyone in order, best first: most phases completed, then the lowest score. A tie goes to seat 0. Whoever won the
 * match comes first even on equal numbers, since going out settles a tie for the win.
 */
export function standings(state: Pick<GameState, 'players' | 'winners'>): number[] {
  const { players, winners } = state;
  return players.map((_, seat) => seat).sort((a, b) => Number(winners.includes(b)) - Number(winners.includes(a))
    || players[b].completed.length - players[a].completed.length || players[a].score - players[b].score || a - b);
}

/** Moves from the end of one round to the deal of the next. */
export function nextRound(state: GameState): GameEvent[] {
  if (state.stage !== 'roundOver') throw new Error('The round is not over.');
  const events: GameEvent[] = [];
  startRound(state, events);
  return events;
}
