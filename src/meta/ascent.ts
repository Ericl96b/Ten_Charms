// The new Tower's climb: sets of ten floors, their Guardians, medallions, seed packets and petals. Pure logic over the
// save data; no presentation. The classic Tower lives in tower.ts and shares nothing with this but the phase pool.
import type { BotId } from '../bots/profiles.ts';
import { TOWER_HEARTS } from '../content.ts';
import { standings } from '../engine/game.ts';
import { PACKETS } from '../engine/cards.ts';
import { TOWER_POOL } from '../engine/phases.ts';
import { createRng, newSeed, shuffle } from '../engine/rng.ts';
import type { GameState, MatchRules, MedallionId, Packet } from '../engine/types.ts';
import {
  FIRST_GUARDIANS, GUARDIANS, HEART_PRICE, MEDALLION_IDS, MEDALLION_LIMIT, MEDALLION_PRICES, PACKET_PRICES, PETALS,
  RULE_IDS, SURPRISE_GUARDIAN, TABLE_ODDS, TABLE_POOLS, type GuardianId, type GuardianLine, type RuleSetId,
} from './ascent-data.ts';
import { ascentOf, type AscentAttempt, type AscentClimb, type AscentProgress, type AscentSet, type SaveData } from './save.ts';
import { FLOOR_PHASES, HISTORY_KEPT, easiestFirst } from './tower.ts';

/** Separate streams for a set's draw, an attempt's phases, and a choice of gifts. */
const SET_NONCE = 0x736574;
const FLOOR_NONCE = 0x666c72;
const OFFER_NONCE = 0x6f6666;
export const SET_FLOORS = 10;
/** The floors of each set, by their last digit, that bring a medallion. */
export const MEDALLION_FLOORS: readonly number[] = [3, 6, 9];
const CHOICES = 3;

export const setOf = (floor: number): number => Math.ceil(floor / SET_FLOORS);
/** A floor's place in its set, 1 to 10. */
export const stepOf = (floor: number): number => ((floor - 1) % SET_FLOORS) + 1;
export const isGuardianStep = (floor: number): boolean => stepOf(floor) === SET_FLOORS;

/* ---------- Drawing a set ---------- */

/** Everyone who could guard a set now: whoever hasn't been beaten since the last time all were. */
export function waitingGuardians(a: AscentProgress): GuardianId[] {
  const allMet = FIRST_GUARDIANS.every((g) => (a.met[g]?.beaten ?? 0) > 0);
  const roster = allMet ? [...FIRST_GUARDIANS, SURPRISE_GUARDIAN] : FIRST_GUARDIANS;
  const waiting = roster.filter((g) => !a.beaten.includes(g));
  return waiting.length > 0 ? waiting : [...roster];
}

function drawGuardian(a: AscentProgress, rng: ReturnType<typeof createRng>): GuardianId {
  const waiting = waitingGuardians(a);
  // A Guardian she has just faced lets the others go first.
  const fresh = waiting.filter((g) => g !== a.lastFaced);
  const from = fresh.length > 0 ? fresh : waiting;
  return from[rng.below(from.length)];
}

function drawRule(a: AscentProgress, rng: ReturnType<typeof createRng>): RuleSetId {
  if (a.ruleQueue.length === 0) {
    a.ruleQueue = shuffle(RULE_IDS.slice(), rng);
    if (a.ruleQueue.length > 1 && a.ruleQueue[0] === a.lastRule) a.ruleQueue.push(a.ruleQueue.shift()!);
  }
  const rule = a.ruleQueue.shift()!;
  a.lastRule = rule;
  return rule;
}

/** How many opponents each of the ten tables has. */
function drawSizes(rng: ReturnType<typeof createRng>, gentleStart: boolean): number[] {
  const sizes = [1, 1, 2, 2, 3, 3];
  const total = TABLE_ODDS.reduce((n, x) => n + x, 0);
  while (sizes.length < SET_FLOORS) {
    let roll = rng.below(total);
    let size = 1;
    while (roll >= TABLE_ODDS[size - 1]) { roll -= TABLE_ODDS[size - 1]; size++; }
    sizes.push(size);
  }
  shuffle(sizes, rng);
  if (gentleStart && sizes[0] !== 1) { const at = sizes.indexOf(1); [sizes[0], sizes[at]] = [1, sizes[0]]; }
  return sizes;
}

/** A whole set: its rule, its Guardian, and who sits at each table. Everything but the phases, which each try draws. */
export function drawSet(a: AscentProgress, tier: number, seed: string): AscentSet {
  const rng = createRng(seed, SET_NONCE);
  const rule = drawRule(a, rng);
  const guardian = drawGuardian(a, rng);
  const pool = TABLE_POOLS[Math.min(tier, TABLE_POOLS.length) - 1].filter((b) => b !== guardian);
  const gentle = tier === 1 && a.totals.climbs === 0;
  const tables = drawSizes(rng, gentle).map((size, i): BotId[] => {
    const seats = shuffle(pool.slice(), rng);
    return i === SET_FLOORS - 1 ? shuffle([guardian, ...seats.slice(0, size - 1)], rng) : seats.slice(0, size);
  });
  return { tier, rule, guardian, tables };
}

/* ---------- The climb ---------- */

export function ownedPackets(a: AscentProgress): Packet[] {
  return PACKETS.filter((p) => PACKET_PRICES[p] === undefined || a.bought.includes(p));
}

export function ownedMedallions(a: AscentProgress): MedallionId[] {
  return MEDALLION_IDS.filter((m) => MEDALLION_PRICES[m] === undefined || a.bought.includes(m));
}

/** Starts a climb on floor 1 with three hearts, the first set drawn, and one packet of new cards planted. */
export function startAscent(save: SaveData, seed: string = newSeed()): AscentClimb {
  const a = ascentOf(save);
  if (a.climb) throw new Error('A climb is already under way.');
  const packets = ownedPackets(a);
  const first = packets[createRng(seed, OFFER_NONCE).below(packets.length)];
  a.climb = {
    floor: 1, hearts: TOWER_HEARTS, run: { floorsCleared: 0, phasesCompleted: 0, guardiansBeaten: 0, petals: 0 },
    set: drawSet(a, 1, seed), attempt: null, medallions: [], spent: [], packets: [first], mended: false, offer: null, beaten: [],
  };
  return a.climb;
}

/** The current try at the floor, drawing its three phases now if there isn't one. Losing a floor draws new phases. */
export function currentTry(save: SaveData, seed: string = newSeed()): AscentAttempt {
  const climb = ascentOf(save).climb;
  if (!climb) throw new Error('No climb is under way.');
  climb.attempt ??= {
    seed,
    phases: easiestFirst(shuffle(TOWER_POOL.slice(), createRng(seed, FLOOR_NONCE)).slice(0, FLOOR_PHASES)),
  };
  return climb.attempt;
}

/** Who sits at this floor's table, and its Guardian if it has one. */
export function tableOf(climb: AscentClimb): { lineup: BotId[]; guardian: GuardianId | null } {
  return { lineup: climb.set.tables[stepOf(climb.floor) - 1].slice(), guardian: isGuardianStep(climb.floor) ? climb.set.guardian : null };
}

/** Every rule of this floor's match: the set's rule, the deck, her medallions, and the Guardian's crown and trick. */
export function ascentRules(climb: AscentClimb): MatchRules {
  const { lineup, guardian } = tableOf(climb);
  const rules: MatchRules = { [climb.set.rule]: true, packets: climb.packets.slice(), medallions: climb.medallions.slice() };
  if (!guardian) return rules;
  const seat = lineup.indexOf(guardian) + 1;
  rules.crownSeat = seat;
  rules.crownName = GUARDIANS[guardian].title;
  if (guardian === 'nightshade') rules.veil = true;
  if (guardian === 'lunaria') rules.fog = true;
  if (guardian === 'marisol') { rules.tide = 'high'; rules.current = true; }
  if (guardian === 'marigold') rules.prize = true;
  if (guardian === 'hoot') rules.openBook = true;
  if (guardian === 'pip') rules.awakeSeat = seat;
  return rules;
}

/** Seat 0's place, 1 for first. */
export function placeOf(game: Pick<GameState, 'players' | 'winners'>): number {
  return standings(game).indexOf(0) + 1;
}

/** Whether these standings clear the floor: ahead of the Guardian, or the top two, or first when there are only two. */
export function clearsFloor(game: Pick<GameState, 'players' | 'winners'>, guardianSeat: number | null): boolean {
  const order = standings(game);
  const mine = order.indexOf(0);
  if (guardianSeat !== null) return mine < order.indexOf(guardianSeat);
  return mine < (game.players.length === 2 ? 1 : 2);
}

export function goalText(opponents: number, guardian: GuardianId | null): string {
  if (guardian) return opponents === 1 ? `Beat ${GUARDIANS[guardian].title}` : `Finish ahead of ${GUARDIANS[guardian].title}`;
  return opponents === 1 ? 'Win this floor' : 'Finish in the top two';
}

/* ---------- Guardians remember ---------- */

/** What a Guardian says as she arrives, by how their past meetings went. */
export function greetingOf(a: AscentProgress, guardian: GuardianId): GuardianLine {
  const met = a.met[guardian];
  if (!met || met.met === 0) return 'first';
  if ((met.met + 1) % 5 === 0) return 'fifth';
  return met.last === 'her' ? 'sheWon' : 'theyWon';
}

/* ---------- Settling a floor ---------- */

export type AscentEnd = { floor: number; oldBest: number; newBest: boolean; run: AscentClimb['run']; guardians: GuardianId[]; medallions: MedallionId[]; packets: Packet[] };

export type FloorReport = {
  cleared: boolean;
  floor: number;
  place: number;
  guardian: GuardianId | null;
  heartsBefore: number;
  heartsAfter: number;
  heartBack: boolean;
  /** Pip's Pillow took the loss. */
  pillow: boolean;
  petals: { phases: number; clear: number; first: number; guardian: number; ribbon: number; total: number };
  /** Every packet was already planted, so petals came instead. */
  planted: number;
  end: AscentEnd | null;
};

/** Ends the climb where it stands: on running out of hearts, or by her choice. Petals are always kept. */
export function endAscent(save: SaveData, now: number = Date.now()): AscentEnd {
  const a = ascentOf(save);
  const climb = a.climb;
  if (!climb) throw new Error('No climb is under way.');
  const oldBest = a.best;
  const newBest = climb.floor > oldBest;
  if (newBest) a.best = climb.floor;
  a.history.unshift({ floor: climb.floor, endedAt: now, newBest });
  a.history.length = Math.min(a.history.length, HISTORY_KEPT);
  a.totals.climbs++;
  a.climb = null;
  if (save.match?.mode.kind === 'ascent') save.match = null;
  return { floor: climb.floor, oldBest, newBest, run: { ...climb.run }, guardians: climb.beaten.slice(), medallions: climb.medallions.slice(), packets: climb.packets.slice() };
}

/** Three choices, or as many as there are, drawn once and kept in the save. */
function drawOffer<T>(from: readonly T[], seed: string): T[] {
  return shuffle(from.slice(), createRng(seed, OFFER_NONCE)).slice(0, CHOICES);
}

/**
 * Records one floor, all at once, so closing the app can neither pay twice nor lose anything. `result` is how the match
 * stood when it ended. Leaving a match halfway counts as a loss.
 */
export function settleFloor(
  save: SaveData, result: { cleared: boolean; place: number; phases: number }, now: number = Date.now(), seed: string = newSeed(),
): FloorReport {
  const a = ascentOf(save);
  const climb = a.climb;
  if (!climb) throw new Error('No climb is under way.');
  const { floor } = climb;
  const { cleared, place } = result;
  const { guardian } = tableOf(climb);
  const heartsBefore = climb.hearts;
  climb.attempt = null;

  const petals = {
    phases: result.phases * PETALS.phase,
    clear: cleared ? PETALS.clear : 0,
    first: cleared && place === 1 ? PETALS.first : 0,
    guardian: cleared && guardian ? PETALS.guardian : 0,
    ribbon: climb.medallions.includes('ribbon') ? PETALS.ribbon : 0,
    total: 0,
  };
  petals.total = petals.phases + petals.clear + petals.first + petals.guardian + petals.ribbon;
  climb.run.phasesCompleted += result.phases;

  if (guardian) {
    const met = (a.met[guardian] ??= { met: 0, beaten: 0, last: null });
    met.met++;
    met.last = cleared ? 'her' : 'them';
    a.lastFaced = guardian;
  }

  let heartBack = false, pillow = false, planted = 0;
  let end: AscentEnd | null = null;
  if (cleared) {
    climb.run.floorsCleared++;
    a.totals.floorsCleared++;
    if (guardian) {
      climb.run.guardiansBeaten++;
      a.totals.guardiansBeaten++;
      climb.beaten.push(guardian);
      a.met[guardian]!.beaten++;
      // Starting a fresh shuffle: everyone else has been beaten, so only this one stays away.
      if (a.beaten.includes(guardian)) a.beaten = [];
      a.beaten.push(guardian);
      heartBack = climb.hearts < TOWER_HEARTS;
      climb.hearts = Math.min(TOWER_HEARTS, climb.hearts + 1);
      const unplanted = ownedPackets(a).filter((p) => !climb.packets.includes(p));
      if (unplanted.length > 0) climb.offer = { kind: 'packet', ids: drawOffer(unplanted, seed) };
      else planted = PETALS.allPlanted;
    } else if (MEDALLION_FLOORS.includes(stepOf(floor))) {
      const fresh = ownedMedallions(a).filter((m) => !climb.medallions.includes(m) && !climb.spent.includes(m));
      if (fresh.length > 0) climb.offer = { kind: 'medallion', ids: drawOffer(fresh, seed) };
    }
    climb.floor++;
    if (setOf(climb.floor) !== climb.set.tier) climb.set = drawSet(a, setOf(climb.floor), seed);
  } else if (climb.medallions.includes('pillow')) {
    pillow = true;
    climb.medallions = climb.medallions.filter((m) => m !== 'pillow');
    climb.spent.push('pillow');
  } else {
    climb.hearts--;
  }
  a.petals += petals.total + planted;
  climb.run.petals += petals.total + planted;
  const heartsAfter = climb.hearts;
  if (heartsAfter <= 0) end = endAscent(save, now);
  return { cleared, floor, place, guardian, heartsBefore, heartsAfter, heartBack, pillow, petals, planted, end };
}

/* ---------- Choices between floors ---------- */

/** Takes one of the offered medallions, putting another back if she already carries three. Null is no thanks. */
export function takeMedallion(save: SaveData, id: MedallionId | null, putBack?: MedallionId): boolean {
  const climb = ascentOf(save).climb;
  if (climb?.offer?.kind !== 'medallion') return false;
  if (id !== null) {
    if (!climb.offer.ids.includes(id)) return false;
    if (climb.medallions.length >= MEDALLION_LIMIT) {
      if (!putBack || !climb.medallions.includes(putBack)) return false;
      climb.medallions = climb.medallions.filter((m) => m !== putBack);
    }
    climb.medallions.push(id);
  }
  climb.offer = null;
  return true;
}

export function plantPacket(save: SaveData, id: Packet): boolean {
  const climb = ascentOf(save).climb;
  if (climb?.offer?.kind !== 'packet' || !climb.offer.ids.includes(id)) return false;
  climb.packets.push(id);
  climb.offer = null;
  return true;
}

/* ---------- Sable's stall ---------- */

/** Buys something that stays hers. False if it's hers already or she can't afford it. */
export function buy(save: SaveData, id: string, price: number): boolean {
  const a = ascentOf(save);
  if (a.bought.includes(id) || a.petals < price) return false;
  a.petals -= price;
  a.bought.push(id);
  return true;
}

export type MendState = 'ready' | 'noClimb' | 'full' | 'used' | 'petals';
export function mendState(a: AscentProgress): MendState {
  if (!a.climb) return 'noClimb';
  if (a.climb.mended) return 'used';
  if (a.climb.hearts >= TOWER_HEARTS) return 'full';
  return a.petals < HEART_PRICE ? 'petals' : 'ready';
}

/** Mends one heart, once in a climb. */
export function mendHeart(save: SaveData): boolean {
  const a = ascentOf(save);
  if (mendState(a) !== 'ready') return false;
  a.petals -= HEART_PRICE;
  a.climb!.hearts++;
  a.climb!.mended = true;
  return true;
}
