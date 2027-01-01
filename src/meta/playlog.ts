// Builds the play notes from a match, a climb or the save. Pure logic: no storage, no network, no clock of its own.
// Nothing in the engine or the bots may read any of this (tests/unit/playlog.test.ts checks).
import type { GameEvent, GameState } from '../engine/types.ts';
import { MAX_ROUNDS, playerCode, type ClimbNote, type MatchNote, type NoteHead, type ProgressNote, type RoundNote } from './playnote.ts';
import type { MatchSummary } from './progress.ts';
import type { AscentEnd } from './ascent.ts';
import type { AscentClimb, SaveData, SavedMatch, TowerClimb } from './save.ts';
import { guardianOf, isGuardianFloor, type ClimbEnd } from './tower.ts';

/** What a match in progress has gathered so far. It carries over a reload. */
export type MatchLog = {
  /** The match it belongs to. */
  seed: string;
  /** The note's ID, chosen at the start, so a match that ends twice still makes one note. */
  id: string;
  ms: number;
  complete: boolean;
  each: RoundNote[];
};

/** The climb under way, across its floors. */
export type ClimbLog = {
  id: string;
  floor: number;
  /** Which try at this floor, or null when the log joined partway through a floor it can't count. */
  attempt: number | null;
  ms: number;
  complete: boolean;
};

export function startLog(match: SavedMatch, id: string, complete: boolean): MatchLog {
  return { seed: match.game.matchSeed, id, ms: 0, complete, each: [] };
}

/** Moves the climb's log on to the attempt now starting. */
export function joinClimb(before: ClimbLog | null, climb: TowerClimb | AscentClimb, id: string): ClimbLog {
  if (!before || climb.floor < before.floor) {
    const fresh = climb.floor === 1 && climb.run.floorsCleared === 0 && climb.hearts === 3;
    return { id, floor: climb.floor, attempt: fresh ? 1 : null, ms: 0, complete: fresh };
  }
  if (climb.floor > before.floor) return { ...before, floor: climb.floor, attempt: 1 };
  return { ...before, attempt: before.attempt === null ? null : before.attempt + 1 };
}

/** Adds each round that ended in these events. The engine's own state holds her turns until the next round begins. */
export function trackRounds(log: MatchLog, game: GameState, events: readonly GameEvent[]): void {
  for (const e of events) {
    if (e.type !== 'roundEnd') continue;
    const r = e.result;
    const me = game.players[0];
    if (log.each.length >= MAX_ROUNDS) { log.complete = false; continue; }
    log.each.push({
      round: r.round,
      phase: r.phasesBefore.slice(),
      done: r.advanced.map((a) => (a ? 1 : 0)),
      out: r.wentOut,
      turns: me.turns ?? 0,
      laid: me.laidTurn ?? null,
      points: r.points[0],
      tide: r.history.filter((x) => x.kind === 'tide').length,
    });
  }
}

export function noteHead(id: string, player: string, at: number, build: string): NoteHead {
  return { v: 1, id, player, code: playerCode(player), at, build };
}

const toMinutes = (ms: number): number => Math.round(ms / 6000) / 10;

export function matchNote(head: NoteHead, log: MatchLog, match: SavedMatch, s: MatchSummary, forfeit: boolean, settings: SaveData['settings'], climb: ClimbLog | null): MatchNote {
  const { game, mode, lineup } = match;
  const r = game.rules ?? {};
  const note: MatchNote = {
    ...head,
    kind: 'match',
    mode: mode.kind === 'campaign' ? 'garden' : mode.kind,
    stop: mode.kind === 'campaign' ? String(mode.stop + 1) : mode.kind === 'glade' || mode.kind === 'cove' ? mode.stop : null,
    variant: game.variant,
    opponents: lineup.slice(),
    rules: {
      ...(r.fog ? { fog: true as const } : {}),
      ...(r.crownSeat ? { crown: lineup[r.crownSeat - 1] } : {}),
      ...(r.tide ? { tide: r.tide } : {}),
      ...(r.current ? { current: true as const } : {}),
    },
    result: forfeit ? 'forfeit' : !s.humanWon ? 'lost' : game.sharedWin ? 'shared' : 'won',
    rounds: s.rounds,
    scores: game.players.map((p) => p.score),
    stars: s.stars,
    minutes: toMinutes(log.ms),
    complete: log.complete,
    each: log.each,
    settings: { hints: settings.hints, bots: settings.botSpeed, anim: settings.animSpeed },
  };
  if (s.tower && climb) {
    note.tower = {
      climb: climb.id,
      floor: s.tower.floor,
      attempt: climb.attempt,
      phases: (game.phases ?? []).slice(),
      guardian: isGuardianFloor(s.tower.floor) ? guardianOf(s.tower.floor) : null,
      heartsBefore: s.tower.heartsBefore,
      heartsAfter: s.tower.heartsAfter,
    };
  }
  // Everything here comes from the match itself, never from the floor's number: these Guardians are drawn.
  if (s.ascent && climb) {
    note.ascent = {
      climb: climb.id,
      floor: s.ascent.floor,
      attempt: climb.attempt,
      phases: (game.phases ?? []).slice(),
      rule: (['swap', 'flower', 'market', 'gift'] as const).find((k) => r[k]) ?? 'none',
      guardian: s.ascent.guardian,
      place: s.ascent.place,
      cleared: s.ascent.cleared,
      packets: (r.packets ?? []).slice(),
      medallions: (r.medallions ?? []).slice(),
      petals: s.ascent.petals.total + s.ascent.planted,
      heartsBefore: s.ascent.heartsBefore,
      heartsAfter: s.ascent.heartsAfter,
    };
  }
  return note;
}

export function climbNote(head: NoteHead, climb: ClimbLog, end: ClimbEnd | AscentEnd, ended: 'hearts' | 'choice'): ClimbNote {
  return {
    ...head,
    kind: 'climb',
    climb: climb.id,
    floor: end.floor,
    ended,
    cleared: end.run.floorsCleared,
    phases: end.run.phasesCompleted,
    guardians: end.run.guardiansBeaten,
    newBest: end.newBest,
    minutes: toMinutes(climb.ms),
    complete: climb.complete,
    ...('packets' in end ? { ascent: { petals: end.run.petals, medallions: end.medallions.slice(), packets: end.packets.slice(), beaten: end.guardians.slice() } } : {}),
  };
}

/** Her progress so far, sent once when she says yes. */
export function progressNote(head: NoteHead, save: SaveData): ProgressNote {
  const { perBot, ...stats } = save.stats;
  const garden = save.campaign.stars.map((n, i) => [String(i + 1), n] as const).filter((_, i) => save.campaign.won[i]);
  const gardenBest = save.campaign.bestRounds.map((n, i) => [String(i + 1), n] as const).filter((x): x is [string, number] => x[1] !== null);
  return {
    ...head,
    kind: 'progress',
    tower: {
      best: save.tower.best,
      climbs: save.tower.totals.climbs,
      cleared: save.tower.totals.floorsCleared,
      guardians: save.tower.totals.guardiansBeaten,
      history: save.tower.history.slice(0, 50).map((c) => [c.floor, Math.round(c.endedAt / 1000)]),
    },
    ...(save.ascent && save.ascent.totals.climbs > 0 ? {
      ascent: {
        best: save.ascent.best,
        climbs: save.ascent.totals.climbs,
        cleared: save.ascent.totals.floorsCleared,
        guardians: save.ascent.totals.guardiansBeaten,
        petals: save.ascent.petals,
        history: save.ascent.history.slice(0, 50).map((c): [number, number] => [c.floor, Math.round(c.endedAt / 1000)]),
      },
    } : {}),
    stats: {
      played: stats.played, won: stats.won, streak: stats.streak, bestStreak: stats.bestStreak, phases: stats.phases, fewestRounds: stats.fewestRounds,
      wentOut: stats.wentOut, skipsPlayed: stats.skipsPlayed, timesSkipped: stats.timesSkipped, wildsUsed: stats.wildsUsed,
    },
    bots: Object.fromEntries(Object.entries(perBot).filter(([, r]) => r.wins + r.losses > 0).map(([b, r]) => [b, [r.wins, r.losses]])),
    stars: { ...Object.fromEntries(garden), ...save.glade.stars, ...save.cove.stars },
    best: { ...Object.fromEntries(gardenBest), ...save.glade.bestRounds, ...save.cove.bestRounds },
  };
}
