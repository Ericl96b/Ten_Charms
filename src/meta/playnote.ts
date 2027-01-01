// The play notes: their exact shape, and the check every note must pass. The game builds notes to this shape, and the
// receiver and the download script both refuse anything else. Nothing here can hold free text.

export type MatchNote = NoteHead & {
  kind: 'match';
  mode: 'garden' | 'glade' | 'cove' | 'free' | 'tower' | 'ascent';
  /** Which stop, on a map. Null in Free Play and both Towers. */
  stop: string | null;
  variant: string;
  opponents: string[];
  rules: { fog?: true; crown?: string; tide?: 'low' | 'high'; current?: true };
  result: 'won' | 'lost' | 'shared' | 'forfeit';
  rounds: number;
  /** Everyone's final score, the player's first, then the opponents in order. */
  scores: number[];
  stars: number;
  /** Minutes with the match on screen. Time with the app in the background isn't counted. */
  minutes: number;
  /** False when the log joined this match partway, so rounds or minutes are missing. */
  complete: boolean;
  each: RoundNote[];
  tower?: { climb: string; floor: number; attempt: number | null; phases: number[]; guardian: string | null; heartsBefore: number; heartsAfter: number };
  /** The new Tower's floor. `tower` is the classic one, up the Secret Stair. */
  ascent?: {
    climb: string; floor: number; attempt: number | null; phases: number[]; rule: string; guardian: string | null;
    place: number; cleared: boolean; packets: string[]; medallions: string[]; petals: number; heartsBefore: number; heartsAfter: number;
  };
  settings: { hints: boolean; bots: 'relaxed' | 'normal' | 'brisk'; anim: 'normal' | 'fast' };
};

export type RoundNote = {
  round: number;
  /** The phase each player was on, and 1 for each who completed it. */
  phase: (number | null)[];
  done: number[];
  /** The seat that went out, 0 being the player, or -1 when no one could. */
  out: number;
  /** The player's own turns, the turn they laid down on (null if they didn't), and their points. */
  turns: number;
  laid: number | null;
  points: number;
  /** How many times the tide turned. */
  tide: number;
};

export type ClimbNote = NoteHead & {
  kind: 'climb';
  climb: string;
  floor: number;
  ended: 'hearts' | 'choice';
  cleared: number;
  phases: number;
  guardians: number;
  newBest: boolean;
  minutes: number;
  complete: boolean;
  /** On a climb of the new Tower: what it earned, carried and planted, and the Guardians it beat. */
  ascent?: { petals: number; medallions: string[]; packets: string[]; beaten: string[] };
};

export type ProgressNote = NoteHead & {
  kind: 'progress';
  tower: { best: number; climbs: number; cleared: number; guardians: number; /** [floor, when it ended, in seconds] */ history: [number, number][] };
  /** The same for the new Tower, once it has been climbed. */
  ascent?: { best: number; climbs: number; cleared: number; guardians: number; petals: number; history: [number, number][] };
  stats: { played: number; won: number; streak: number; bestStreak: number; phases: number; fewestRounds: number | null; wentOut: number; skipsPlayed: number; timesSkipped: number; wildsUsed: number };
  /** Wins and losses against each opponent played. */
  bots: Record<string, [number, number]>;
  /** Stars and best rounds for each stop won, by stop: 1 to 5 in the Garden, then the other maps' own names. */
  stars: Record<string, number>;
  best: Record<string, number>;
};

export type NoteHead = {
  v: 1;
  /** Random, and different for every note, so a note sent twice is kept once. */
  id: string;
  /** The phone's long random ID. */
  player: string;
  code: string;
  /** When it was written, in ms. */
  at: number;
  build: string;
  /** Only on notes sent to test the receiver. */
  test?: true;
};

export type Note = MatchNote | ClimbNote | ProgressNote;

/** The most rounds one note lists. Longer matches keep their totals but list only these, and count as incomplete. */
export const MAX_ROUNDS = 100;
/** The largest request the receiver reads, and the most notes in one. */
export const MAX_BODY = 64 * 1024;
export const MAX_BATCH = 10;

type Check = (v: unknown) => boolean;

const whole = (lo: number, hi: number): Check => (v) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const number = (lo: number, hi: number): Check => (v) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const text = (re: RegExp): Check => (v) => typeof v === 'string' && re.test(v);
const oneOf = (...all: unknown[]): Check => (v) => all.includes(v);
const orNull = (c: Check): Check => (v) => v === null || c(v);
const flag: Check = (v) => typeof v === 'boolean';
const list = (c: Check, min: number, max: number): Check => (v) => Array.isArray(v) && v.length >= min && v.length <= max && v.every(c);
const record = (key: RegExp, c: Check, max: number): Check => (v) => {
  if (!plain(v)) return false;
  const all = Object.entries(v);
  return all.length <= max && all.every(([k, x]) => key.test(k) && c(x));
};
/** Exactly these fields. A name ending in `?` may be missing. Anything else at all fails. */
const shape = (fields: Record<string, Check>): Check => {
  const wanted = new Map(Object.entries(fields).map(([k, c]) => [k.replace(/\?$/, ''), { c, optional: k.endsWith('?') }]));
  return (v) => plain(v)
    && Object.keys(v).every((k) => wanted.has(k))
    && [...wanted].every(([k, w]) => (Object.hasOwn(v, k) ? w.c(v[k]) : w.optional));
};

function plain(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const CODE = /^[A-Z]{4}-\d{4}$/;
const uuid = text(UUID);
const bot = text(/^[a-z]{2,12}$/);
/** The name of a rule, a medallion or a kind of card. */
const word = text(/^[a-z]{2,12}$/);
const stop = text(/^([1-5]|[a-z][1-3])$/);
const STOP_KEY = /^([1-5]|[a-z][1-3])$/;
const phase = whole(1, 99);
const minutes = number(0, 100_000);
const count = whole(0, 10_000_000);

const HEAD: Record<string, Check> = {
  v: oneOf(1), id: uuid, player: uuid, code: text(CODE), at: whole(1, 9_999_999_999_999), build: text(/^[0-9a-z]{1,16}$/), 'test?': oneOf(true),
};

const SHAPES: Record<Note['kind'], Check> = {
  match: shape({
    ...HEAD,
    kind: oneOf('match'),
    mode: oneOf('garden', 'glade', 'cove', 'free', 'tower', 'ascent'),
    stop: orNull(stop),
    variant: text(/^[a-zA-Z]{1,12}$/),
    opponents: list(bot, 1, 7),
    rules: shape({ 'fog?': oneOf(true), 'crown?': bot, 'tide?': oneOf('low', 'high'), 'current?': oneOf(true) }),
    result: oneOf('won', 'lost', 'shared', 'forfeit'),
    rounds: whole(1, 10_000),
    scores: list(whole(0, 1_000_000), 2, 8),
    stars: whole(0, 3),
    minutes,
    complete: flag,
    each: list(shape({
      round: whole(1, 10_000), phase: list(orNull(phase), 2, 8), done: list(oneOf(0, 1), 2, 8), out: whole(-1, 7),
      turns: whole(0, 10_000), laid: orNull(whole(0, 10_000)), points: whole(0, 100_000), tide: whole(0, 10_000),
    }), 0, MAX_ROUNDS),
    'tower?': shape({
      climb: uuid, floor: whole(1, 100_000), attempt: orNull(whole(1, 1000)), phases: list(phase, 1, 10), guardian: orNull(bot),
      heartsBefore: whole(0, 10), heartsAfter: whole(0, 10),
    }),
    'ascent?': shape({
      climb: uuid, floor: whole(1, 100_000), attempt: orNull(whole(1, 1000)), phases: list(phase, 1, 10), rule: word, guardian: orNull(bot),
      place: whole(1, 8), cleared: flag, packets: list(word, 0, 10), medallions: list(word, 0, 10), petals: whole(0, 1000),
      heartsBefore: whole(0, 10), heartsAfter: whole(0, 10),
    }),
    settings: shape({ hints: flag, bots: oneOf('relaxed', 'normal', 'brisk'), anim: oneOf('normal', 'fast') }),
  }),
  climb: shape({
    ...HEAD,
    kind: oneOf('climb'), climb: uuid, floor: whole(1, 100_000), ended: oneOf('hearts', 'choice'), cleared: count, phases: count, guardians: count,
    newBest: flag, minutes, complete: flag,
    'ascent?': shape({ petals: count, medallions: list(word, 0, 10), packets: list(word, 0, 10), beaten: list(bot, 0, 1000) }),
  }),
  progress: shape({
    ...HEAD,
    kind: oneOf('progress'),
    tower: shape({ best: count, climbs: count, cleared: count, guardians: count, history: list(list(whole(0, 9_999_999_999), 2, 2), 0, 50) }),
    'ascent?': shape({ best: count, climbs: count, cleared: count, guardians: count, petals: count, history: list(list(whole(0, 9_999_999_999), 2, 2), 0, 50) }),
    stats: shape({
      played: count, won: count, streak: count, bestStreak: count, phases: count, fewestRounds: orNull(count), wentOut: count,
      skipsPlayed: count, timesSkipped: count, wildsUsed: count,
    }),
    bots: record(/^[a-z]{2,12}$/, list(count, 2, 2), 40),
    stars: record(STOP_KEY, whole(0, 3), 40),
    best: record(STOP_KEY, count, 40),
  }),
};

/** The note, if it is exactly one of the three kinds with every field in range, or else null. */
export function checkNote(raw: unknown): Note | null {
  if (!plain(raw) || typeof raw.kind !== 'string' || !Object.hasOwn(SHAPES, raw.kind)) return null;
  return SHAPES[raw.kind as Note['kind']](raw) ? (raw as unknown as Note) : null;
}

const WORDS = ['ROSE', 'LILY', 'IRIS', 'FERN', 'MOSS', 'PLUM', 'PEAR', 'MINT', 'SAGE', 'LEAF', 'BUDS', 'WREN', 'DOVE', 'MOON', 'STAR', 'TIDE'];

/** The short code a player can read out, such as ROSE-4821. It comes from their ID, but the ID can't be worked out from it. */
export function playerCode(id: string): string {
  let n = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) n = Math.imul(n ^ id.charCodeAt(i), 0x01000193);
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d) >>> 0;
  return `${WORDS[n % WORDS.length]}-${String(Math.floor(n / WORDS.length) % 10_000).padStart(4, '0')}`;
}
