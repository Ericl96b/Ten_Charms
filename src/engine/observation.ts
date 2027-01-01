// The only view of a game a bot ever receives: its own hand plus public information.
import { nextSeat, openStall } from './game.ts';
import { phaseFor } from './phases.ts';
import type { Card, GameState, HistoryEntry, LaidGroup, Packet, Stage, Suit, Tide, Variant } from './types.ts';

export type PublicPlayer = {
  seat: number;
  /** Null while phases are being picked in Choose Your Phase. */
  phase: number | null;
  completed: number[];
  laidDown: boolean;
  pendingSkip: boolean;
  score: number;
  /** Left out entirely in the fog, for every player. */
  cardCount?: number;
  /** For players who have laid down this round: 1 for the first to do so, and so on. */
  laidOrder?: number;
  /** For players who have laid down this round: how many of their own turns they have started since. */
  turnsSinceLay?: number;
};

/** What the new Tower's rules put in plain sight. A match without any of them has none of this. */
export type Twists = {
  /** Who plays after this seat, the way the table is going now. */
  next: number;
  packets: Packet[];
  flower?: number;
  /** The Market Stall, and which of its cards this player could take. */
  stall?: { cards: Card[]; open: number[] };
  veil?: Suit;
  /** By seat, the cards still lying face up from the deal. */
  open?: Card[][];
  /** Wild Swap is on, and whether the one trade of the turn is still to come. */
  swap?: { ready: boolean };
  prize?: boolean;
  awakeSeat?: number;
  /** The Lily Pad's two cards, shown only to the player choosing between them. */
  lily?: Card[];
};

export type Observation = {
  seat: number;
  hand: Card[];
  ownPhase: number | null;
  variant: Variant;
  stage: Stage;
  playerCount: number;
  current: number;
  round: number;
  players: PublicPlayer[];
  discardTop: Card | null;
  groups: LaidGroup[];
  history: HistoryEntry[];
  drawCount: number;
  /** This player's own hand as it was dealt this round. */
  dealt: Card[];
  /** Present, and true, only under Moonlit Fog. */
  fog?: true;
  /** Present only under the Thorned Crown: the seat whose groups only it may add to. */
  crownSeat?: number;
  /** Present only with the Tide rule: how it stands, and how many turns are left with this one. */
  tide?: Tide;
  /** The second discard, which everyone can see, while the tide is low. */
  discardUnder?: Card | null;
  /** This match's own phase list, when it has one (a Tower floor). Public: everyone plays it. */
  phases?: number[];
  twists?: Twists;
};

function twistsOf(state: GameState, seat: number): Twists | undefined {
  const r = state.rules;
  if (!r || !(r.swap || r.flower || r.market || r.gift || r.veil || r.prize || r.openBook || r.awakeSeat !== undefined || r.packets || r.medallions)) return undefined;
  const t: Twists = { next: nextSeat(state, seat), packets: (r.packets ?? []).slice() };
  if (state.flowerNum !== undefined) t.flower = state.flowerNum;
  if (state.stall) t.stall = { cards: state.stall.slice(), open: openStall(state).map((c) => c.id) };
  if (state.veilSuit) t.veil = state.veilSuit;
  if (state.openIds) t.open = state.players.map((p, i) => p.hand.filter((c) => state.openIds![i]?.includes(c.id)));
  if (r.swap) t.swap = { ready: !state.swapped };
  if (r.prize) t.prize = !!state.prize;
  if (r.awakeSeat !== undefined) t.awakeSeat = r.awakeSeat;
  if (state.lily && seat === state.current) t.lily = state.lily.slice();
  return t;
}

/** Builds a fresh copy, so nothing in it aliases the game. */
export function observe(state: GameState, seat: number): Observation {
  const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
  const hiding = state.stage === 'choose';
  const fog = state.rules?.fog === true;
  const crown = state.rules?.crownSeat;
  const twists = twistsOf(state, seat);
  return {
    seat,
    hand: copy(state.players[seat].hand),
    // With Otto's Raft this names the shorter version, which is the one this player has to build.
    ownPhase: state.players[seat].phase === null ? null : phaseFor(state.rules, seat, state.players[seat].phase!),
    variant: state.variant,
    stage: state.stage,
    playerCount: state.playerCount,
    current: state.current,
    round: state.round,
    players: state.players.map((p, i) => {
      const pub: PublicPlayer = {
        seat: i,
        phase: hiding && i !== seat ? null : p.phase,
        completed: p.completed.slice(),
        laidDown: p.laidDown,
        pendingSkip: p.pendingSkip,
        score: p.score,
      };
      if (!fog) pub.cardCount = p.hand.length;
      if (p.laidDown && p.laidOrder !== undefined) {
        pub.laidOrder = p.laidOrder;
        pub.turnsSinceLay = (p.turns ?? 0) - (p.laidTurn ?? 0);
      }
      return pub;
    }),
    discardTop: copy(state.discardPile[state.discardPile.length - 1] ?? null),
    groups: copy(state.groups),
    history: copy(state.history),
    drawCount: state.drawPile.length,
    dealt: copy(state.players[seat].dealt ?? state.players[seat].hand),
    ...(fog ? { fog: true as const } : {}),
    ...(crown !== undefined ? { crownSeat: crown } : {}),
    ...(state.tide ? { tide: copy(state.tide) } : {}),
    ...(state.tide && !state.tide.high ? { discardUnder: copy(state.discardPile[state.discardPile.length - 2] ?? null) } : {}),
    ...(state.phases ? { phases: state.phases.slice() } : {}),
    ...(twists ? { twists: copy(twists) } : {}),
  };
}
