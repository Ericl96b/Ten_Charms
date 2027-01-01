export type Suit = 'rose' | 'moss' | 'moonstone' | 'honey';
export const SUITS: readonly Suit[] = ['rose', 'moss', 'moonstone', 'honey'];

export type NumberCard = {
  id: number; kind: 'num'; num: number; suit: Suit;
  /** A Twin: it counts as either `num` or this. */
  alt?: number;
  /** A Seedling: its number goes up by one at the start of each of its holder's turns. */
  growing?: true;
};
export type WildCard = { id: number; kind: 'wild' };
export type SkipCard = { id: number; kind: 'skip' };
/** Played as a discard, it turns the direction of play round. */
export type ReverseCard = { id: number; kind: 'reverse' };
/** Used instead of drawing, it fetches one of the last five discards. */
export type MagpieCard = { id: number; kind: 'magpie' };
export type Card = NumberCard | WildCard | SkipCard | ReverseCard | MagpieCard;

/** The new kinds of card the new Tower can add to the deck, four at a time. */
export type Packet = 'reverse' | 'twin' | 'seedling' | 'magpie';

/** What the human can carry up the new Tower. Only some change the rules of a match; the rest work between floors. */
export type MedallionId = 'pillow' | 'raft' | 'carrot' | 'spectacles' | 'bubble' | 'ribbon' | 'acorn' | 'thimble' | 'shell' | 'lily';
/** The medallions used by tapping them during a turn. */
export type ActiveMedallion = 'carrot' | 'spectacles' | 'shell' | 'lily';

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
  | { kind: 'current' }
  /** A Parting Gift at the start of the round, just as private. */
  | { kind: 'gift' }
  /** A card was traded for a laid-down Wild. */
  | { kind: 'swap'; seat: number; card: Card; wild: Card }
  /** A Magpie went under the discard pile. What it fetched follows as a pickup. */
  | { kind: 'magpie'; seat: number; card: Card };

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
  /** The Prize Wild, won this round and held from the start of the next. */
  prizeWild?: Card;
  /** The card kept for the next round with the Acorn. */
  kept?: Card;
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

  /* The new Tower. Each ten floors bring one of the next four. */
  /** Wild Swap: once a turn, trade the exact card for a Wild in a laid-down Set, Run or Color run. */
  swap?: true;
  /** Flower of the Round: one number is also wild, and it changes every round. */
  flower?: true;
  /** Market Stall: three cards lie face up to draw from, and the discards can't be drawn. */
  market?: true;
  /** Parting Gift: everyone passes one card before the first turn of every round. */
  gift?: true;

  /* What a Guardian brings to their own table, on top of that. */
  /** Moth Veil: one color a round can't be taken from the discards or the stall. */
  veil?: true;
  /** The Prize Wild: the first to lay down starts the next round holding an extra Wild. */
  prize?: true;
  /** Open Book: everyone's first two dealt cards lie face up until they leave the hand. */
  openBook?: true;
  /** Too Much Cocoa: every third turn of this seat is a double turn. */
  awakeSeat?: number;

  /** The packets of new cards in this match's deck. */
  packets?: Packet[];
  /** Seat 0's medallions. Public, like everything on the table. */
  medallions?: MedallionId[];
};

/** `left` counts the turns until the tide turns, with the one being played. A skipped turn counts too. */
export type Tide = { high: boolean; left: number };

export type GameState = {
  version: 1;
  /** 1 clockwise, -1 the other way. Only in a match whose deck has Reverses. */
  dir?: 1 | -1;
  /** This round's wild number, under Flower of the Round. */
  flowerNum?: number;
  /** The Market Stall's face-up cards: three, or fewer once the draw pile has run dry. */
  stall?: Card[];
  /** This round's veiled color, under the Moth Veil. */
  veilSuit?: Suit;
  /** By seat, the ids of the cards dealt face up under Open Book. */
  openIds?: number[][];
  /** The Prize Wild on display, until someone lays down. */
  prize?: Card | null;
  /** Turns until the awake seat's double turn, counting the one being played. */
  cocoa?: number;
  /** The turn being played is the extra half of a double turn. */
  extraTurn?: true;
  /** The current player has traded for a Wild this turn. */
  swapped?: true;
  /** The pass under way is the Parting Gift, before the first turn. */
  gifting?: true;
  /** Seat 0's once-a-round medallions already used this round. */
  used?: MedallionId[];
  /** The Lily Pad's two cards, waiting for seat 0 to keep one. Only seat 0 may see them. */
  lily?: Card[];
  /** The card the Spectacles showed seat 0. Only seat 0 knows it. */
  peeked?: number;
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
  | { type: 'draw'; source: 'stall'; cardId: number }
  /** Uses a Magpie instead of drawing, to take `takeId` from the last five discards. */
  | { type: 'magpie'; cardId: number; takeId: number }
  /** Trades a card for the Wild standing in for it in a laid-down group. */
  | { type: 'swapWild'; cardId: number; groupId: number; wildId: number }
  /** Seat 0's medallions. The Shell needs the card to trade away. */
  | { type: 'useMedallion'; id: ActiveMedallion; cardId?: number }
  /** Keeps one of the Lily Pad's two cards. */
  | { type: 'lilyPick'; cardId: number }
  /** Between rounds, keeps one of seat 0's leftover cards for the next (the Acorn), or changes that choice. */
  | { type: 'keepCard'; cardId: number | null }
  | { type: 'pass'; seat: number; cardId: number }
  | { type: 'layDown'; groups: GroupPlan[] }
  | { type: 'hit'; cardId: number; groupId: number; end?: 'low' | 'high' }
  | { type: 'discard'; cardId: number; target?: number };

export type GameEvent =
  | { type: 'roundStart'; round: number; dealer: number; first: number; seed: string; startSkip: boolean }
  | { type: 'phaseChosen'; seat: number }
  | { type: 'turnStart'; seat: number }
  | { type: 'turnSkipped'; seat: number }
  | { type: 'draw'; seat: number; source: 'pile' | 'discard' | 'under' | 'stall'; card: Card }
  | { type: 'tide'; high: boolean }
  /** The Current, or the Parting Gift, is waiting for everyone's card. */
  | { type: 'passStart'; gift?: true }
  | { type: 'passed'; moves: { from: number; to: number; card: Card }[]; gift?: true }
  /** The Market Stall was set out or refilled. */
  | { type: 'stall'; cards: Card[] }
  | { type: 'grow'; seat: number; cards: Card[] }
  | { type: 'magpie'; seat: number; magpie: Card; card: Card }
  | { type: 'swap'; seat: number; card: Card; wild: Card; groupId: number }
  | { type: 'reverse'; seat: number; dir: 1 | -1 }
  /** The awake seat plays again. */
  | { type: 'cocoa'; seat: number }
  /** The first to lay down wins the Prize Wild for their next round. */
  | { type: 'prizeWon'; seat: number; card: Card }
  | { type: 'medallion'; id: MedallionId; cards?: Card[] }
  | { type: 'reshuffle'; count: number }
  | { type: 'noDraw'; seat: number }
  | { type: 'layDown'; seat: number; phase: number; groupIds: number[]; wilds: number }
  | { type: 'hit'; seat: number; card: Card; groupId: number; end?: 'low' | 'high' }
  | { type: 'discard'; seat: number; card: Card }
  | { type: 'skipPlayed'; seat: number; target: number; targetCards: number; targetLaidDown: boolean; missed?: true }
  | { type: 'skipNoTarget'; seat: number }
  | { type: 'goOut'; seat: number; by: 'discard' | 'hit' }
  /** No one could go out, so the round ended with every hand still held. */
  | { type: 'stalemate' }
  | { type: 'roundEnd'; result: RoundResult }
  | { type: 'matchEnd'; winners: number[]; shared: boolean };

export type StepResult = { ok: true; events: GameEvent[] } | { ok: false; reason: string };
