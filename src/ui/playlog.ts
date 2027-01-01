// Play notes on the phone: her answer, the match being logged, the notes waiting to go, and sending them.
// Every way in is wrapped so that nothing here can stop or slow the game: a failure is silent, and at worst a note is lost.
import type { GameEvent } from '../engine/types.ts';
import { climbNote, joinClimb, matchNote, noteHead, progressNote, startLog, trackRounds, type ClimbLog, type MatchLog } from '../meta/playlog.ts';
import { MAX_BATCH, playerCode, type Note } from '../meta/playnote.ts';
import type { MatchSummary } from '../meta/progress.ts';
import { onStorageFull, type SavedMatch } from '../meta/save.ts';
import type { AscentEnd } from '../meta/ascent.ts';
import type { ClimbEnd } from '../meta/tower.ts';
import { app } from './app.ts';

/** Apart from the save, so a backup code never holds any of it. */
const KEY = 'ten-charms.playlog';
const OUTBOX_KEY = 'ten-charms.playlog.outbox';
export const MAX_WAITING = 300;
/** Below the receiver's limit, which counts the same characters. Every note is plain ASCII. */
const MAX_SEND = 48 * 1024;
const TIMEOUT_MS = 12_000;
/** A longer gap than this between moves means the phone was put down or stopped the app, so it isn't all play. */
const MAX_GAP_MS = 5 * 60_000;

type LogState = {
  answer: 'yes' | 'no' | null;
  /** The phone's long random ID. Made when she first says yes. */
  player: string | null;
  /** Something may have reached the receiver, so there may be something to delete. */
  sent: boolean;
  /** The latest note the receiver confirmed, exactly as sent. */
  last: Note | null;
  /** She asked for her notes to be deleted, and it hasn't happened yet. */
  forget: boolean;
  match: MatchLog | null;
  climb: ClimbLog | null;
  /** The climb under way in the new Tower. Both Towers can have one. */
  ascent: ClimbLog | null;
  /** The last match already noted. */
  done: string | null;
};

const fresh = (): LogState => ({ answer: null, player: null, sent: false, last: null, forget: false, match: null, climb: null, ascent: null, done: null });

function read(): LogState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<LogState> | null;
    return raw && typeof raw === 'object' ? { ...fresh(), ...raw } : fresh();
  } catch {
    return fresh();
  }
}

function waiting(): Note[] {
  try {
    const raw = JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? raw as Note[] : [];
  } catch {
    return [];
  }
}

function write(s: LogState): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}

/** Keeps the newest notes. When there's no room, the older half goes, and if that isn't enough, all of them. */
function writeWaiting(notes: Note[]): void {
  let keep = notes.slice(-MAX_WAITING);
  for (;;) {
    try {
      if (keep.length === 0) localStorage.removeItem(OUTBOX_KEY);
      else localStorage.setItem(OUTBOX_KEY, JSON.stringify(keep));
      return;
    } catch {
      if (keep.length === 0) return;
      keep = keep.slice(Math.floor(keep.length / 2) + 1);
    }
  }
}

/** The save needs the room: every unsent note gives way, and so does the last one kept for show. */
onStorageFull(() => {
  if (!localStorage.getItem(OUTBOX_KEY) && !localStorage.getItem(KEY)) return false;
  localStorage.removeItem(OUTBOX_KEY);
  const s = read();
  localStorage.removeItem(KEY);
  write({ ...s, last: null, match: null });
  return true;
});

function quietly(job: () => void): void {
  try { job(); } catch { /* the game goes on without its note */ }
}

/** A random v4 UUID. crypto.randomUUID is missing on iOS before 15.4. */
function uuid(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const head = (s: LogState, id = uuid()) => noteHead(id, s.player!, Date.now(), __BUILD__);

function queue(note: Note): void {
  writeWaiting([...waiting().filter((n) => n.id !== note.id), note]);
}

/* ---------- Her answer ---------- */

export function sharing(): boolean { return read().answer === 'yes'; }
export function answered(): boolean { return read().answer !== null; }

export type SharingDetails = { on: boolean; code: string | null; last: Note | null; sent: boolean; deleting: boolean };

export function sharingDetails(): SharingDetails {
  const s = read();
  return { on: s.answer === 'yes', code: s.player ? playerCode(s.player) : null, last: s.last, sent: s.sent, deleting: s.forget };
}

/** She said yes: her progress so far goes first, then each match as it ends. */
export function startSharing(): void {
  quietly(() => {
    const s = read();
    if (s.answer === 'yes') return;
    s.answer = 'yes';
    s.player ??= uuid();
    // A match already under way is logged from here on, and its note says so.
    if (app.save.match) logOf(s, app.save.match);
    mark = atTable() ? Date.now() : 0;
    write(s);
    queue(progressNote(head(s), app.save));
    void sync();
  });
}

/** She said no, or turned it off: recording stops, and anything unsent is gone. */
export function stopSharing(): void {
  quietly(() => {
    localStorage.removeItem(OUTBOX_KEY);
    write({ ...read(), answer: 'no', match: null, climb: null, ascent: null, done: null });
  });
}

/** Deletes what she has shared: now if she's online, or else as soon as she is. True if it's done. */
export async function forgetShared(): Promise<boolean> {
  try {
    localStorage.removeItem(OUTBOX_KEY);
    write({ ...read(), forget: true, last: null });
    await sync();
    return !read().forget;
  } catch {
    return false;
  }
}

/** "Reset all progress": sharing goes off, unsent notes go, and what was shared goes too if she asks. */
export function resetSharing(deleteShared: boolean): void {
  stopSharing();
  if (deleteShared) void forgetShared();
}

/** Another save took this one's place, so the match and climb being logged are gone. Her answer stays. */
export function saveReplaced(): void {
  quietly(() => write({ ...read(), match: null, climb: null, ascent: null, done: null }));
}

/* ---------- Following the game ---------- */

/** When the match on screen was last looked at, or 0 while there is none or the app is in the background. */
let mark = 0;
const atTable = (): boolean => !document.hidden && app.current?.dataset.screen === 'table';

function tick(log: MatchLog): void {
  const now = Date.now();
  if (mark > 0) log.ms += Math.min(MAX_GAP_MS, Math.max(0, now - mark));
  mark = document.hidden ? 0 : now;
}

function begin(s: LogState, match: SavedMatch, complete: boolean): MatchLog {
  s.match = startLog(match, uuid(), complete);
  s.done = null;
  const climb = app.save.tower.climb;
  if (match.mode.kind === 'tower' && climb) s.climb = joinClimb(s.climb, climb, uuid());
  const ascent = app.save.ascent?.climb;
  if (match.mode.kind === 'ascent' && ascent) s.ascent = joinClimb(s.ascent, ascent, uuid());
  return s.match;
}

/** The log of this match, starting one partway if there's none. */
const logOf = (s: LogState, match: SavedMatch): MatchLog => (s.match?.seed === match.game.matchSeed ? s.match : begin(s, match, false));

export function matchStarted(match: SavedMatch): void {
  quietly(() => {
    mark = Date.now();
    const s = read();
    if (s.answer !== 'yes') return;
    begin(s, match, true);
    write(s);
  });
}

export function matchResumed(match: SavedMatch): void {
  quietly(() => {
    mark = document.hidden ? 0 : Date.now();
    const s = read();
    if (s.answer !== 'yes' || s.done === match.game.matchSeed) return;
    logOf(s, match);
    write(s);
  });
}

/** Called with each move, once the save has it. */
export function matchEvents(match: SavedMatch, events: readonly GameEvent[]): void {
  quietly(() => {
    const s = read();
    if (s.answer !== 'yes') return;
    const log = logOf(s, match);
    tick(log);
    trackRounds(log, match.game, events);
    write(s);
  });
}

/** A match ended or was forfeited. `summary` comes from finishMatch, so it holds the hearts and floor as they were. */
export function matchFinished(match: SavedMatch, summary: MatchSummary, forfeit: boolean): void {
  quietly(() => {
    const s = read();
    if (s.answer !== 'yes' || s.done === match.game.matchSeed) return;
    const log = logOf(s, match);
    tick(log);
    mark = 0;
    const which = match.mode.kind === 'ascent' ? 'ascent' : 'climb';
    const climb = match.mode.kind === 'tower' || match.mode.kind === 'ascent' ? s[which] : null;
    if (climb) climb.ms += log.ms;
    const note = matchNote(head(s, log.id), log, match, summary, forfeit, app.save.settings, climb);
    const end = summary.tower?.end ?? summary.ascent?.end;
    const last = end && climb ? climbNote(head(s), climb, end, 'hearts') : null;
    s.done = match.game.matchSeed;
    s.match = null;
    if (end) s[which] = null;
    write(s);
    queue(note);
    if (last) queue(last);
    void sync();
  });
}

/** She ended the climb herself, on Tower home. */
export function climbEnded(end: ClimbEnd | AscentEnd): void {
  quietly(() => {
    const s = read();
    if (s.answer !== 'yes') return;
    const which = 'packets' in end ? 'ascent' : 'climb';
    const climb = s[which] ?? { id: uuid(), floor: end.floor, attempt: null, ms: 0, complete: false };
    // A floor left unfinished goes with the climb, but its minutes were still played. The other Tower's match stays.
    if (!app.save.match) {
      if (s.match) climb.ms += s.match.ms;
      s.match = null;
    }
    s[which] = null;
    write(s);
    queue(climbNote(head(s), climb, end, 'choice'));
    void sync();
  });
}

/* ---------- Sending ---------- */

type Reply = { ok?: unknown; refused?: unknown };

/** The live game talks only to the real receiver, and only from its own address: a copy on a PC never sends anything. */
const reachable = (): boolean => location.hostname === __PLAY_HOST__ && navigator.onLine !== false;

async function post(path: string, body: string): Promise<{ status: number; reply: Reply } | null> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    // Plain text, so the browser doesn't have to ask the receiver first.
    const res = await fetch(__RECEIVER__ + path, { method: 'POST', body, headers: { 'Content-Type': 'text/plain' }, credentials: 'omit', cache: 'no-store', signal: stop.signal });
    return { status: res.status, reply: res.ok ? await res.json() as Reply : {} };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

let current: Promise<void> | null = null;
let again = false;

/** Sends what's waiting. Only one runs at a time; asking again while it runs makes it look once more. */
export function sync(): Promise<void> {
  if (current) { again = true; return current; }
  current = (async () => {
    try {
      do { again = false; await pass(); } while (again);
    } catch { /* it tries again at the next match, launch or connection */ }
    current = null;
  })();
  return current;
}

async function pass(): Promise<void> {
  if (!reachable()) return;
  for (;;) {
    const s = read();
    if (s.forget) {
      // Deleting comes first, so notes from after she asked are never caught by it.
      if (s.player && s.sent) {
        const res = await post('/forget', JSON.stringify({ player: s.player }));
        if (res?.status !== 200) return;
      }
      const now = read();
      write({ ...now, forget: false, sent: false, last: null, player: now.answer === 'yes' ? now.player : null });
      continue;
    }
    if (s.answer !== 'yes') return;
    const batch: Note[] = [];
    let size = 0;
    for (const n of waiting().slice(0, MAX_BATCH)) {
      size += JSON.stringify(n).length;
      if (batch.length > 0 && size > MAX_SEND) break;
      batch.push(n);
    }
    if (batch.length === 0) return;
    if (!s.sent) write({ ...s, sent: true });
    const res = await post('/notes', JSON.stringify({ notes: batch }));
    if (!res) return;
    // A request the receiver can't read would never get through, so it mustn't hold up the rest.
    const unreadable = res.status === 400 || res.status === 413;
    if (res.status !== 200 && !unreadable) return;
    const ids = (v: unknown) => (Array.isArray(v) ? v : []);
    const stored = new Set(ids(res.reply.ok));
    const settled = unreadable ? new Set<unknown>(batch.map((n) => n.id)) : new Set([...stored, ...ids(res.reply.refused)]);
    if (!batch.some((n) => settled.has(n.id))) return;
    writeWaiting(waiting().filter((n) => !settled.has(n.id)));
    const latest = batch.filter((n) => stored.has(n.id)).pop();
    const now = read();
    if (latest && now.answer === 'yes' && !now.forget) write({ ...now, last: latest });
  }
}

export function startPlayLog(): void {
  window.addEventListener('online', () => void sync());
  document.addEventListener('visibilitychange', () => quietly(() => {
    if (!document.hidden) {
      // Time on the map, with a match left for later, isn't time playing it.
      mark = atTable() ? Date.now() : 0;
      void sync();
      return;
    }
    const s = read();
    if (s.answer === 'yes' && s.match && app.current?.dataset.screen === 'table') {
      tick(s.match);
      write(s);
    }
    mark = 0;
  }));
  void sync();
}
