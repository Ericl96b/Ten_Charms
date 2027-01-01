// Everything that persists on the device, with a schema version and one rolling backup.
import type { BotId } from '../bots/profiles.ts';
import type { GameState, MedallionId, Packet } from '../engine/types.ts';
import type { DecorId, GuardianId, RuleSetId } from './ascent-data.ts';

export const SCHEMA = 3;
const KEY = 'ten-charms.save';
const BACKUP_KEY = 'ten-charms.save.backup';
/** One untouched copy of the save as it was before the Moonlit Glade update. Written once, never changed. */
const SNAPSHOT_KEY = 'ten-charms.save.pre-map2';
/** Likewise, one untouched copy of the save as it was before the Tower update. */
const TOWER_SNAPSHOT_KEY = 'ten-charms.save.pre-tower';

export type GladeStopId = 'g1' | 'a1' | 'a2' | 'b1' | 'b2' | 'g2' | 'g3';

export type CoveStopId = 'c1' | 'l1' | 'l2' | 'r1' | 'r2' | 'c2' | 'c3';

/** Mermaid Cove progress. Access comes from beating Lunaria, so it needs no flag here. */
export type CoveProgress = {
  /** Stops won, earliest first. */
  winOrder: CoveStopId[];
  stars: Partial<Record<CoveStopId, number>>;
  bestRounds: Partial<Record<CoveStopId, number>>;
};

/** Moonlit Glade progress. Map 2 access itself comes from campaign.won, so it needs no flag here. */
export type GladeProgress = {
  /** Stops won, earliest first. The order decides which open stop gets the Play button. */
  winOrder: GladeStopId[];
  stars: Partial<Record<GladeStopId, number>>;
  bestRounds: Partial<Record<GladeStopId, number>>;
  fogLifted: boolean;
  /** The one-time path reveal has started, so it can never play again. */
  revealSeen: boolean;
  /** The fog-lift scene is owed and hasn't started yet. */
  liftScenePending: boolean;
  /** The Journey place she last viewed. Named for the maps, from before the Crossroads existed. */
  lastMap: 'garden' | 'glade' | 'crossroads' | 'cove';
};

/** The phases and opponents of one attempt at a floor: fixed when drawn, kept until the attempt ends. */
export type TowerAttempt = { seed: string; phases: number[]; lineup: BotId[]; guardian: BotId | null };

/** The running totals of one climb, for the run-over screen. */
export type TowerRun = { floorsCleared: number; phasesCompleted: number; guardiansBeaten: number };

export type TowerClimb = {
  floor: number;
  hearts: number;
  run: TowerRun;
  /** The current attempt's draw, or null until one is drawn. Never carried by a backup code. */
  attempt: TowerAttempt | null;
};

/** One finished climb, for the history. `endedAt` is a timestamp in ms. */
export type TowerClimbRecord = { floor: number; endedAt: number; newBest: boolean };

/** Everything the Tower keeps. Her best floor is 0 until she has climbed. */
export type TowerProgress = {
  best: number;
  history: TowerClimbRecord[];
  totals: { climbs: number; floorsCleared: number; guardiansBeaten: number };
  climb: TowerClimb | null;
  /** The one-time Crossroads reveal has started, so it can never play again. */
  revealSeen: boolean;
};

/* ---------- The new Tower ---------- */

/** Ten floors drawn together: their rule, their Guardian, and who sits at each table. */
export type AscentSet = {
  tier: number; rule: RuleSetId; guardian: GuardianId; tables: BotId[][];
  /** Its rule card and Guardian have been turned over for her. */
  shown?: true;
};
/** One try at a floor. Only the phases change from try to try. */
export type AscentAttempt = { seed: string; phases: number[] };
export type AscentOffer = { kind: 'medallion'; ids: MedallionId[] } | { kind: 'packet'; ids: Packet[] };

export type AscentClimb = {
  floor: number;
  hearts: number;
  run: TowerRun & { petals: number };
  set: AscentSet;
  /** Null until the floor's intro draws one. Never carried by a backup code. */
  attempt: AscentAttempt | null;
  medallions: MedallionId[];
  /** Medallions used up this climb, which aren't offered again. */
  spent: MedallionId[];
  /** The new cards planted in the deck so far. */
  packets: Packet[];
  /** The one heart a climb may buy has been bought. */
  mended: boolean;
  /** A choice she has earned and not yet made. */
  offer: AscentOffer | null;
  /** The Guardians beaten on the way up. */
  beaten: GuardianId[];
};

/** Everything the new Tower keeps. The classic one keeps its own, in `tower`. */
export type AscentProgress = {
  best: number;
  history: TowerClimbRecord[];
  totals: { climbs: number; floorsCleared: number; guardiansBeaten: number };
  climb: AscentClimb | null;
  petals: number;
  /** Everything bought from Sable, by id. */
  bought: string[];
  /** The decorations she has chosen to show. */
  shown: DecorId[];
  met: Partial<Record<GuardianId, { met: number; beaten: number; last: 'her' | 'them' | null }>>;
  /** The Guardians beaten since the last time all had been, who stay away until the rest are. */
  beaten: GuardianId[];
  lastFaced: GuardianId | null;
  /** The rule sets still to come before any repeats. */
  ruleQueue: RuleSetId[];
  lastRule: RuleSetId | null;
  /** What has been explained once already. */
  taught: string[];
  /** The Secret Stair's one moment has started, so it can never play again. */
  stairSeen: boolean;
};

export type Settings = {
  music: number;
  sfx: number;
  botSpeed: 'relaxed' | 'normal' | 'brisk';
  animSpeed: 'normal' | 'fast';
  reducedMotion: boolean;
  hints: boolean;
  confirmDiscard: boolean;
};

/** Every bot with a line in Stats. Lunaria's wisps have none. */
export type StatBotId = Exclude<BotId, 'puff' | 'haze'>;

export type Stats = {
  played: number;
  won: number;
  streak: number;
  bestStreak: number;
  phases: number;
  fewestRounds: number | null;
  wentOut: number;
  skipsPlayed: number;
  timesSkipped: number;
  wildsUsed: number;
  perBot: Record<StatBotId, { wins: number; losses: number }>;
};

export type MatchMode = { kind: 'campaign'; stop: number } | { kind: 'glade'; stop: GladeStopId } | { kind: 'cove'; stop: CoveStopId } | { kind: 'free' } | { kind: 'tower'; floor: number } | { kind: 'ascent'; floor: number };

/** What the Charms need to remember across a match. */
export type MatchTracker = {
  attempts: Record<number, number>;
  failStreak: number;
  neverFailedTwice: boolean;
  wasFarBehind: boolean;
  laidThisTurn: boolean;
  /** The human lost a turn to a Skip this match. Missing in matches saved before Map 2. */
  wasSkipped?: boolean;
};

export type SavedMatch = {
  game: GameState;
  lineup: BotId[];
  mode: MatchMode;
  back: string;
  cloth: string;
  boss: boolean;
  ui: { order: number[]; sort: 'number' | 'color' | 'custom'; slots: number[][]; roundShown: number };
  tracker: MatchTracker;
  botTurns: number[];
  /** Dev-only: when set, bot dice are repeatable. */
  botSeed?: string;
  botDraws?: number;
};

export type SaveData = {
  schema: number;
  settings: Settings;
  campaign: { won: boolean[]; stars: number[]; bestRounds: (number | null)[] };
  glade: GladeProgress;
  cove: CoveProgress;
  equipped: { back: string; cloth: string; music: string };
  charms: string[];
  stats: Stats;
  tutorial: { done: boolean; seen: number[] };
  install: { dismissedAt: number };
  backupPrompted: boolean;
  match: SavedMatch | null;
  tower: TowerProgress;
  /** Absent until the new Tower first needs it, so an older save loads exactly as it was. Read it with `ascentOf`. */
  ascent?: AscentProgress;
};

export function defaultAscent(): AscentProgress {
  return {
    best: 0, history: [], totals: { climbs: 0, floorsCleared: 0, guardiansBeaten: 0 }, climb: null, petals: 0, bought: [], shown: [],
    met: {}, beaten: [], lastFaced: null, ruleQueue: [], lastRule: null, taught: [], stairSeen: false,
  };
}

/** The new Tower's part of the save, started the first time anything asks for it. */
export function ascentOf(save: SaveData): AscentProgress {
  return (save.ascent ??= defaultAscent());
}

export function defaultTower(): TowerProgress {
  return { best: 0, history: [], totals: { climbs: 0, floorsCleared: 0, guardiansBeaten: 0 }, climb: null, revealSeen: false };
}

function defaultGlade(): GladeProgress {
  return { winOrder: [], stars: {}, bestRounds: {}, fogLifted: false, revealSeen: false, liftScenePending: false, lastMap: 'garden' };
}

function defaultCove(): CoveProgress {
  return { winOrder: [], stars: {}, bestRounds: {} };
}

export function defaultSave(): SaveData {
  const prefersReduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    schema: SCHEMA,
    settings: { music: 0.5, sfx: 0.8, botSpeed: 'normal', animSpeed: 'normal', reducedMotion: prefersReduced, hints: true, confirmDiscard: false },
    campaign: { won: [false, false, false, false, false], stars: [0, 0, 0, 0, 0], bestRounds: [null, null, null, null, null] },
    glade: defaultGlade(),
    cove: defaultCove(),
    equipped: { back: 'rose-lattice', cloth: 'blush-gingham', music: 'garden-waltz' },
    charms: [],
    stats: {
      played: 0, won: 0, streak: 0, bestStreak: 0, phases: 0, fewestRounds: null, wentOut: 0, skipsPlayed: 0, timesSkipped: 0, wildsUsed: 0,
      perBot: {
        pip: { wins: 0, losses: 0 }, marigold: { wins: 0, losses: 0 }, briar: { wins: 0, losses: 0 },
        hoot: { wins: 0, losses: 0 }, nightshade: { wins: 0, losses: 0 },
        lumi: { wins: 0, losses: 0 }, mallow: { wins: 0, losses: 0 }, velvet: { wins: 0, losses: 0 }, fennel: { wins: 0, losses: 0 },
        sable: { wins: 0, losses: 0 }, mossback: { wins: 0, losses: 0 }, lunaria: { wins: 0, losses: 0 },
        shelby: { wins: 0, losses: 0 }, otto: { wins: 0, losses: 0 }, coral: { wins: 0, losses: 0 }, finn: { wins: 0, losses: 0 },
        inka: { wins: 0, losses: 0 }, barnaby: { wins: 0, losses: 0 }, marisol: { wins: 0, losses: 0 },
      },
    },
    tutorial: { done: false, seen: [] },
    install: { dismissedAt: 0 },
    backupPrompted: false,
    match: null,
    tower: defaultTower(),
  };
}

/** Each entry upgrades a save from version N to N + 1. Add to this list; never rewrite old entries. */
const MIGRATIONS: Record<number, (old: Record<string, unknown>) => Record<string, unknown>> = {
  // The Moonlit Glade. Everything already saved stays exactly as it was.
  1: (old) => ({ ...old, glade: defaultGlade() }),
  // The Tower and the Crossroads. Everything already saved stays exactly as it was.
  2: (old) => ({ ...old, tower: old.tower ?? defaultTower() }),
};

/** Brings any readable save up to the current shape, filling in anything missing from defaults. */
export function migrate(raw: unknown): SaveData {
  if (typeof raw !== 'object' || raw === null) throw new Error('Not a save');
  let data = raw as Record<string, unknown>;
  let version = typeof data.schema === 'number' ? data.schema : 0;
  if (version > SCHEMA) throw new Error('Save is from a newer version');
  while (version < SCHEMA) {
    const step = MIGRATIONS[version];
    if (step) data = step(data);
    version++;
  }
  const base = defaultSave();
  const merged = { ...base, ...data, schema: SCHEMA } as SaveData;
  merged.settings = { ...base.settings, ...(data.settings as object) };
  merged.campaign = { ...base.campaign, ...(data.campaign as object) };
  merged.glade = { ...base.glade, ...(data.glade as object) };
  if (!Array.isArray(merged.glade.winOrder)) throw new Error('Bad save');
  // Mermaid Cove only adds to a save, so one from before it needs no upgrade step: it starts with nothing won.
  merged.cove = { ...base.cove, ...(data.cove as object) };
  if (!Array.isArray(merged.cove.winOrder)) throw new Error('Bad save');
  merged.equipped = { ...base.equipped, ...(data.equipped as object) };
  merged.tutorial = { ...base.tutorial, ...(data.tutorial as object) };
  merged.install = { ...base.install, ...(data.install as object) };
  merged.stats = { ...base.stats, ...(data.stats as object) };
  merged.stats.perBot = { ...base.stats.perBot, ...(merged.stats.perBot ?? {}) };
  if (!Array.isArray(merged.charms)) throw new Error('Bad save');
  const tower = (data.tower ?? {}) as Partial<TowerProgress>;
  merged.tower = { ...base.tower, ...tower, totals: { ...base.tower.totals, ...(tower.totals ?? {}) } };
  if (!Array.isArray(merged.tower.history)) throw new Error('Bad save');
  // The new Tower only adds to a save too, so the schema stays as it was and an older build can still read the save.
  if (data.ascent) {
    const fresh = defaultAscent();
    const ascent = data.ascent as Partial<AscentProgress>;
    const a = (merged.ascent = { ...fresh, ...ascent, totals: { ...fresh.totals, ...(ascent.totals ?? {}) } });
    for (const list of [a.history, a.bought, a.shown, a.beaten, a.ruleQueue, a.taught]) if (!Array.isArray(list)) throw new Error('Bad save');
  }
  for (const list of [merged.campaign.won, merged.campaign.stars, merged.campaign.bestRounds]) {
    if (!Array.isArray(list) || list.length !== 5) throw new Error('Bad save');
  }
  if (merged.match && !merged.match.game?.players) merged.match = null;
  // Moonlit Trial A's list became the Moonlit Phases (Change Request 04), on the same phase ids, so a Trial A match
  // saved before then simply carries on as a Moonlit Phases match. Nothing else in the save changes.
  if (merged.match && (merged.match.game.variant as string) === 'trialA') merged.match.game.variant = 'moonlit';
  return merged;
}

function read(key: string): SaveData | null {
  try {
    const text = localStorage.getItem(key);
    return text ? migrate(JSON.parse(text)) : null;
  } catch {
    return null;
  }
}

/** Keeps the save as it stood before its first upgrade to the Moonlit Glade schema, and to the Tower schema. */
function snapshotOldSave(): void {
  for (const [key, before] of [[SNAPSHOT_KEY, 2], [TOWER_SNAPSHOT_KEY, 3]] as const) {
    try {
      const text = localStorage.getItem(KEY);
      if (!text || localStorage.getItem(key)) continue;
      const version = (JSON.parse(text) as { schema?: unknown }).schema;
      if (typeof version === 'number' && version < before) localStorage.setItem(key, text);
    } catch { /* the upgrade still goes ahead; the rolling backup remains */ }
  }
}

export function loadSave(): SaveData {
  snapshotOldSave();
  return read(KEY) ?? read(BACKUP_KEY) ?? defaultSave();
}

let lastGood: string | null = null;

/** Asked to free some room when the save doesn't fit. Returns whether it could. */
let makeRoom: () => boolean = () => false;

export function onStorageFull(free: () => boolean): void {
  makeRoom = free;
}

export function writeSave(data: SaveData): void {
  const write = () => {
    const text = JSON.stringify(data);
    if (lastGood === null) lastGood = localStorage.getItem(KEY);
    if (lastGood) localStorage.setItem(BACKUP_KEY, lastGood);
    localStorage.setItem(KEY, text);
    lastGood = text;
  };
  try {
    write();
  } catch {
    // Storage can be full or blocked. The play notes give way first; after that, the game keeps playing from memory.
    try { if (makeRoom()) write(); } catch { /* still no room */ }
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(BACKUP_KEY);
  } catch { /* nothing to clear */ }
  lastGood = null;
}

export function requestPersistence(): void {
  try {
    void navigator.storage?.persist?.();
  } catch { /* not supported */ }
}

/* ---------- Backup codes ---------- */

const PREFIX = 'TC1-';

function checksum(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function encode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decode(code: string): string {
  const bin = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/**
 * A copyable code holding progress. The match in progress stays out of it, and so does a climb's current draw, so a
 * restored climb draws its floor afresh.
 */
export function exportCode(data: SaveData): string {
  const tower = data.tower ? { ...data.tower, climb: data.tower.climb ? { ...data.tower.climb, attempt: null } : null } : data.tower;
  const ascent = data.ascent?.climb ? { ...data.ascent, climb: { ...data.ascent.climb, attempt: null } } : data.ascent;
  const text = JSON.stringify({ ...data, match: null, tower, ascent });
  return `${PREFIX}${checksum(text)}.${encode(text)}`;
}

export function importCode(code: string): SaveData | null {
  try {
    const trimmed = code.trim();
    if (!trimmed.startsWith(PREFIX)) return null;
    const dot = trimmed.indexOf('.');
    const sum = trimmed.slice(PREFIX.length, dot);
    const text = decode(trimmed.slice(dot + 1));
    if (checksum(text) !== sum) return null;
    return migrate(JSON.parse(text));
  } catch {
    return null;
  }
}
