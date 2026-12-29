export type Suit = 'rose' | 'moss' | 'moonstone' | 'honey';
export const SUITS: readonly Suit[] = ['rose', 'moss', 'moonstone', 'honey'];

export type NumberCard = { id: number; kind: 'num'; num: number; suit: Suit };
export type WildCard = { id: number; kind: 'wild' };
export type SkipCard = { id: number; kind: 'skip' };
export type Card = NumberCard | WildCard | SkipCard;

export type GroupType = 'set' | 'run' | 'color' | 'colorRun' | 'evens' | 'odds';
/** `pair` only changes the label: a Pair follows the Set rules. */
export type GroupReq = { type: GroupType; size: number; pair?: boolean };

/**
 * `trialB` and `trialC` are the Moonlit Trials: Free Play only, played like `moonlit` on another list. Trial A's list
 * became the Moonlit Phases in Change Request 04; a saved Trial A match loads as `moonlit` (see migrate in save.ts).
 */
export type Variant = 'standard' | 'sprint' | 'choose' | 'moonlit' | 'trialB' | 'trialC' | 'tower' | 'cove';

/** A placed card: what it was, and the value its position fixes it to. */
export type Placed = { card: Card; num?: number; suit?: Suit };

export type LaidGroup = {
  id: number;
  owner: number;
  type: GroupType;
  /** Run and color run cards are kept low to high. */
  cards: Placed[];
  /** The number of a set, the first number of a run or color run. */
  num?: number;
  /** The suit of a color group or color run. */
  suit?: Suit;
};

export type HistoryEntry =
  | { kind: 'discard'; seat: number; card: Card; pickedUpBy?: number }
  | { kind: 'pickup'; seat: number; card: Card }
  /** The player drew from the pile, leaving this discard on top. */
  | { kind: 'pass'; seat: number; card: Card | null }
  /** The discard pile, except its top card, went back into the draw pile. */
  | { kind: 'reshuffle' }
  /** The tide turned. */
  | { kind: 'tide'; high: boolean }
  /** The Current: everyone passed one card to the left. Which cards moved is private to the two players. */
  | { kind: 'current' };

/** `pass` is the Current: everyone picks a card to pass to the left. */
export type Stage = 'choose' | 'draw' | 'play' | 'pass' | 'roundOver' | 'matchOver';

export type PlayerState = {
  hand: Card[];
  /** The hand as dealt this round. Its owner saw it, so it is the owner's to remember. */
  dealt?: Card[];
  /** Turns this player has started this round. A skipped turn isn't one. */
  turns?: number;
  /** `turns` when this player laid down this round. */
  laidTurn?: number;
  /** 1 for the first player to lay down this round, 2 for the next, and so on. */
  laidOrder?: number;
  /** The phase being attempted this round, or null while choosing. */
  phase: number | null;
  completed: number[];
  laidDown: boolean;
  pendingSkip: boolean;
  score: number;
};

export type RoundResult = {
  round: number;
  seed: string;
  /** -1 when the round ended because no one could go out. */
  wentOut: number;
  hands: Card[][];
  points: number[];
  phasesBefore: (number | null)[];
  advanced: boolean[];
  totals: number[];
  history: HistoryEntry[];
};

/** Table rules beyond the classic game. A match without them plays exactly as before. */
export type MatchRules = {
  /** Moonlit Fog: no one sees anyone else's card count. */
  fog?: boolean;
  /** The Thorned Crown: only this seat may add to its own laid-down groups. */
  crownSeat?: number;
  /** The crown wearer's name, for the reason given when a hit is refused. */
  crownName?: string;
  /**
   * Mermaid Cove's Tide, and how it stands as each round begins. Low: the top two discards are in reach. High: the
   * discard pile is under water. It turns after every two trips round the table.
   */
  tide?: 'low' | 'high';
  /** The Current: each time the tide comes in, everyone passes one card to the player on their left. */
  current?: true;
};

/** `left` counts the turns until the tide turns, with the one being played. A skipped turn counts too. */
export type Tide = { high: boolean; left: number };

export type GameState = {
  version: 1;
  /** Only in a match with the Tide rule. */
  tide?: Tide;
  /** Each seat's card for the Current, while the stage is `pass`. */
  passing?: (number | null)[];
  rules?: MatchRules;
  /**
   * This match's own list of phases, for a match whose list isn't its variant's: a Tower floor's three phases.
   * Public, like every phase list. Missing in every other match.
   */
  phases?: number[];
  /** How many players have laid down this round. */
  layCount?: number;
  variant: Variant;
  playerCount: number;
  matchSeed: string;
  round: number;
  roundSeed: string;
  reshuffles: number;
  /** Reshuffles in a row with no lay-down or hit between them. Missing in saves from before it existed. */
  quietReshuffles?: number;
  dealer: number;
  current: number;
  stage: Stage;
  players: PlayerState[];
  drawPile: Card[];
  discardPile: Card[];
  groups: LaidGroup[];
  nextGroupId: number;
  history: HistoryEntry[];
  lastRound: RoundResult | null;
  winners: number[];
  sharedWin: boolean;
};

export type GroupPlan = { cardIds: number[]; runStart?: number };

export type Action =
  | { type: 'choosePhase'; seat: number; phase: number }
  /** `under` is the second discard, in reach at low tide. */
  | { type: 'draw'; source: 'pile' | 'discard' | 'under' }
  | { type: 'pass'; seat: number; cardId: number }
  | { type: 'layDown'; groups: GroupPlan[] }
  | { type: 'hit'; cardId: number; groupId: number; end?: 'low' | 'high' }
  | { type: 'discard'; cardId: number; target?: number };

export type GameEvent =
  | { type: 'roundStart'; round: number; dealer: number; first: number; seed: string; startSkip: boolean }
  | { type: 'phaseChosen'; seat: number }
  | { type: 'turnStart'; seat: number }
  | { type: 'turnSkipped'; seat: number }
  | { type: 'draw'; seat: number; source: 'pile' | 'discard' | 'under'; card: Card }
  | { type: 'tide'; high: boolean }
  /** The Current is waiting for everyone's card. */
  | { type: 'passStart' }
  | { type: 'passed'; moves: { from: number; to: number; card: Card }[] }
  | { type: 'reshuffle'; count: number }
  | { type: 'noDraw'; seat: number }
  | { type: 'layDown'; seat: number; phase: number; groupIds: number[]; wilds: number }
  | { type: 'hit'; seat: number; card: Card; groupId: number; end?: 'low' | 'high' }
  | { type: 'discard'; seat: number; card: Card }
  | { type: 'skipPlayed'; seat: number; target: number; targetCards: number; targetLaidDown: boolean }
  | { type: 'skipNoTarget'; seat: number }
  | { type: 'goOut'; seat: number; by: 'discard' | 'hit' }
  /** No one could go out, so the round ended with every hand still held. */
  | { type: 'stalemate' }
  | { type: 'roundEnd'; result: RoundResult }
  | { type: 'matchEnd'; winners: number[]; shared: boolean };

export type StepResult = { ok: true; events: GameEvent[] } | { ok: false; reason: string };
