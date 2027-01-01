import { isFlower, isPlain } from './cards.ts';
import { SUITS, type Card, type GroupPlan, type GroupReq, type GroupType, type LaidGroup, type MatchRules, type NumberCard, type Placed, type Suit, type Variant } from './types.ts';

const set = (size: number): GroupReq => ({ type: 'set', size });
const run = (size: number): GroupReq => ({ type: 'run', size });
const color = (size: number): GroupReq => ({ type: 'color', size });
const colorRun = (size: number): GroupReq => ({ type: 'colorRun', size });
const evens = (size: number): GroupReq => ({ type: 'evens', size });
const odds = (size: number): GroupReq => ({ type: 'odds', size });
const pair = (): GroupReq => ({ type: 'set', size: 2, pair: true });

/**
 * Requirements by phase id. 1 through 10 are the classic list; 21 through 30 are the Moonlit list. 11 through 20 are
 * the Moonlit list from before Change Request 04, kept only so a match already in progress at the update can finish.
 */
export const PHASES: Record<number, GroupReq[]> = {
  1: [set(3), set(3)],
  2: [set(3), run(4)],
  3: [set(4), run(4)],
  4: [run(7)],
  5: [run(8)],
  6: [run(9)],
  7: [set(4), set(4)],
  8: [color(7)],
  9: [set(5), set(2)],
  10: [set(5), set(3)],
  // The retired Moonlit list, from the simulation in SIMULATION_MAP2.md. No new match uses it (see matchPhases).
  11: [run(4), pair(), pair()],
  12: [odds(4), evens(4)],
  13: [pair(), pair(), pair(), pair()],
  14: [evens(7)],
  15: [colorRun(3), set(3)],
  16: [set(4), color(4)],
  17: [colorRun(4), run(4)],
  18: [colorRun(5), pair()],
  19: [set(3), set(3), set(3)],
  20: [colorRun(6)],
  // The Moonlit list: Finalist A of SIMULATION_MOONLIT_REFINEMENT.md (Change Request 04), easiest first.
  21: [set(3), set(3), pair()],
  22: [odds(8)],
  23: [evens(8)],
  24: [set(4), pair(), pair()],
  25: [colorRun(4), pair(), pair()],
  26: [set(4), color(4)],
  27: [colorRun(3), colorRun(3)],
  28: [colorRun(4), set(3)],
  29: [colorRun(3), set(4)],
  30: [colorRun(5), pair()],
  // Free Play trials of other refined lists, from the same report: Trial B is 31 to 40, Trial C 41 to 50,
  // each easiest first. They play exactly like the Moonlit Phases.
  31: [evens(7)],
  32: [colorRun(3), set(3)],
  33: [color(6)],
  34: [set(3), color(5)],
  35: [colorRun(3), set(3), pair()],
  36: [odds(8)],
  37: [set(4), color(4)],
  38: [colorRun(4), set(3)],
  39: [colorRun(3), set(4)],
  40: [colorRun(5), pair()],
  41: [evens(7)],
  42: [colorRun(3), set(3)],
  43: [color(6)],
  44: [set(3), color(5)],
  45: [colorRun(3), set(3), pair()],
  46: [set(3), set(3), pair()],
  47: [evens(8)],
  48: [set(4), color(4)],
  49: [colorRun(4), set(3)],
  50: [colorRun(5), pair()],
  // Mermaid Cove's list: Runs and Color runs, like waves. Easiest first, by scripts/simulate-cove.ts.
  51: [run(4), pair(), pair()],
  52: [colorRun(3), run(3)],
  53: [run(4), color(4)],
  54: [run(5), pair()],
  55: [colorRun(3), pair(), pair()],
  56: [run(5), set(3)],
  57: [colorRun(4), pair()],
  58: [colorRun(3), run(5)],
  59: [colorRun(4), run(4)],
  60: [colorRun(6)],
};

const ALL_PHASES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const SPRINT_PHASES = [1, 3, 5, 7, 9];
const MOONLIT_PHASES = [21, 22, 23, 24, 25, 26, 27, 28, 29, 30];
const COVE_PHASES = [51, 52, 53, 54, 55, 56, 57, 58, 59, 60];
/** The Moonlit list before Change Request 04. Only a match already in progress at the update still plays it. */
export const RETIRED_MOONLIT_PHASES = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
export const CLASSIC_PHASE_COUNT = ALL_PHASES.length;
/** Each Moonlit Trial's list, in order. */
const TRIAL_PHASES: Partial<Record<Variant, number[]>> = {
  trialB: [31, 32, 33, 34, 35, 36, 37, 38, 39, 40],
  trialC: [41, 42, 43, 44, 45, 46, 47, 48, 49, 50],
};
export const TRIAL_VARIANTS = ['trialB', 'trialC'] as const;

/**
 * The Tower's pool: every distinct phase in the game, once each, in TOWER_SPEC.md §4.1's order. Classic 1 to 10, the
 * Moonlit Phases 21 to 30, and the five phases only Moonlit Trial B adds, 31 to 35. The retired list isn't in it.
 */
export const TOWER_POOL: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35];

/**
 * The pool easiest first, by mean own turns to complete in SIMULATION_MOONLIT_REFINEMENT.md §3, with phases within 5%
 * of each other kept in pool order. tests/unit/tower-rules.test.ts recomputes it from that report.
 */
export const TOWER_ORDER: readonly number[] = [2, 31, 32, 1, 33, 34, 35, 4, 21, 22, 23, 24, 25, 26, 5, 3, 27, 28, 6, 8, 29, 30, 9, 7, 10];

/**
 * With Otto's Raft, every Run and Color run needs one card fewer, though never under three. Each pool phase has a twin
 * of itself on these terms, at its own id plus this.
 */
export const RAFT_OFFSET = 1000;
for (const id of TOWER_POOL) {
  PHASES[RAFT_OFFSET + id] = PHASES[id].map((r) => ((r.type === 'run' || r.type === 'colorRun') && r.size > 3 ? { ...r, size: r.size - 1 } : r));
}

/** The phase this seat really builds: the same one, or its Raft version for the seat with that medallion. */
export function phaseFor(rules: Pick<MatchRules, 'medallions'> | undefined, seat: number, phase: number): number {
  return seat === 0 && rules?.medallions?.includes('raft') && PHASES[RAFT_OFFSET + phase] ? RAFT_OFFSET + phase : phase;
}

/** The list a new match on this variant plays. A match already under way reads its own list with matchPhases. */
export function phaseSequence(variant: Variant): number[] {
  // A Tower floor always carries its own list (GameState.phases), so this is only a placeholder that no match plays.
  if (variant === 'tower') return [];
  if (variant === 'moonlit') return MOONLIT_PHASES;
  if (variant === 'cove') return COVE_PHASES;
  const trial = TRIAL_PHASES[variant];
  if (trial) return trial;
  return variant === 'sprint' ? SPRINT_PHASES : ALL_PHASES;
}

/** Just what matchPhases reads: a game, or a bot's observation of one. Both hold only public phase progress. */
export type PhaseProgress = { variant: Variant; phases?: readonly number[]; players: readonly { phase: number | null; completed: readonly number[] }[] };

const isRetired = (phase: number | null) => phase !== null && RETIRED_MOONLIT_PHASES.includes(phase);

/**
 * The list this match plays. A Moonlit match begun before Change Request 04 is the only one with retired phase ids,
 * since every new Moonlit match starts on the current list, so it finishes on the retired list. Everything else
 * plays its variant's list.
 */
export function matchPhases(game: PhaseProgress): number[] {
  if (game.phases) return game.phases.slice();
  if (game.variant === 'moonlit' && game.players.some((p) => isRetired(p.phase) || p.completed.some(isRetired))) return RETIRED_MOONLIT_PHASES;
  return phaseSequence(game.variant);
}

/** The Moonlit Phases and its Free Play trials: the same group types, rules and Charms, on different lists. */
export function isMoonlitFamily(variant: Variant): boolean {
  return variant === 'moonlit' || TRIAL_PHASES[variant] !== undefined;
}

export function isMoonlitPhase(phase: number): boolean {
  return phase > CLASSIC_PHASE_COUNT;
}

/** The number a player sees: a Moonlit phase, or a trial's, shows its place in its own list of ten. */
export function phaseNumber(phase: number): number {
  return isMoonlitPhase(phase) ? ((phase - CLASSIC_PHASE_COUNT - 1) % 10) + 1 : phase;
}

/**
 * The number a player sees in this match. A match with its own list (a Tower floor) numbers its phases 1, 2 and 3 by
 * their place in it; every other match shows exactly phaseNumber.
 */
export function displayPhase(game: PhaseProgress, phase: number): number {
  if (game.phases) {
    const at = game.phases.indexOf(phase);
    if (at >= 0) return at + 1;
  }
  return phaseNumber(phase);
}

/** The phase after this one in this match's list, or null after the last. */
export function nextPhaseInList(game: PhaseProgress, phase: number): number | null {
  const list = matchPhases(game);
  const at = list.indexOf(phase);
  return at >= 0 && at + 1 < list.length ? list[at + 1] : null;
}

export function groupLabel(req: GroupReq): string {
  if (req.pair) return 'Pair';
  if (req.type === 'colorRun') return `Color run of ${req.size}`;
  if (req.type === 'evens') return `${req.size} Evens`;
  if (req.type === 'odds') return `${req.size} Odds`;
  const name = req.type === 'set' ? 'Set' : 'Run';
  return req.type === 'color' ? `${req.size} of one Color` : `${name} of ${req.size}`;
}

/** Repeated groups are counted: "4 Pairs", "Run of 4 + 2 Pairs", "3 Sets of 3", "2 Color runs of 3". */
function moonlitText(reqs: readonly GroupReq[]): string {
  const parts: string[] = [];
  for (let i = 0; i < reqs.length; i++) {
    let count = 1;
    while (i + 1 < reqs.length && groupLabel(reqs[i + 1]) === groupLabel(reqs[i])) { count++; i++; }
    const label = groupLabel(reqs[i]);
    if (count === 1) parts.push(label);
    else parts.push(reqs[i].pair ? `${count} Pairs` : `${count} ${label.replace(/^(Set|Run|Color run)/, '$1s')}`);
  }
  return parts.join(' + ');
}

export function phaseText(phase: number): string {
  const reqs = PHASES[phase];
  if (isMoonlitPhase(phase)) return moonlitText(reqs);
  if (reqs.length === 2 && reqs[0].type === reqs[1].type && reqs[0].size === reqs[1].size) {
    return `2 ${reqs[0].type === 'set' ? 'Sets' : 'Runs'} of ${reqs[0].size}`;
  }
  return reqs.map(groupLabel).join(' + ');
}

function parityReason(type: 'evens' | 'odds'): string {
  return type === 'evens' ? 'That card is odd — this group is Evens.' : 'That card is even — this group is Odds.';
}

export type GroupCheck =
  | { ok: true; cards: Placed[]; num?: number; suit?: Suit }
  | { ok: false; reason: string; partial: boolean };

/** Works out a run's first number: fill the gaps, then spend leftover Wilds upward, then downward. */
function runPlacement(naturals: number[], size: number, runStart?: number, plural = 'Runs', one = 'Run'): { start: number } | { reason: string } {
  const lo = Math.min(...naturals);
  const hi = Math.max(...naturals);
  if (hi - lo + 1 > size) return { reason: hi === 12 ? `${plural} can't go past 12.` : `Those numbers don't fit in a ${one} of ${size}.` };
  if (size > 12) return { reason: `${plural} can't go past 12.` };
  if (runStart !== undefined) {
    if (runStart < 1) return { reason: `${plural} can't go below 1.` };
    if (runStart + size - 1 > 12) return { reason: `${plural} can't go past 12.` };
    if (lo < runStart || hi > runStart + size - 1) return { reason: `Those cards don't fit that ${one}.` };
    return { start: runStart };
  }
  let start = lo;
  if (start + size - 1 > 12) start = 12 - size + 1;
  return { start };
}

/**
 * Checks cards against one group requirement. `exact` demands the required count;
 * without it a too-short group is reported as partial, which drives the slot status.
 */
export function checkGroup(req: GroupReq, cards: readonly Card[], runStart?: number, flower?: number): GroupCheck {
  const fail = (reason: string, partial = false): GroupCheck => ({ ok: false, reason, partial });
  if (cards.some((c) => c.kind === 'skip')) return fail("Skips can't be part of a group.");
  const action = cards.find((c) => !isPlain(c));
  if (action) return fail(`${action.kind === 'reverse' ? 'Reverses' : 'Magpies'} can't be part of a group.`);
  if (cards.some((c) => isSpecial(c, flower))) return checkSpecial(req, cards, runStart, flower);
  const naturals = cards.filter((c) => c.kind === 'num');
  if (cards.length > 0 && naturals.length === 0) return fail('Each group needs at least one non-Wild card.');
  if (cards.length > req.size) return fail(`This group only takes ${req.size} cards.`);

  if (req.type === 'set') {
    const nums = new Set(naturals.map((c) => c.num));
    if (nums.size > 1) return fail('A Set needs cards of the same number.');
    if (cards.length < req.size) return fail('', true);
    const num = naturals[0].num;
    return { ok: true, num, cards: cards.map((card) => ({ card, num })) };
  }

  if (req.type === 'color') {
    const suits = new Set(naturals.map((c) => c.suit));
    if (suits.size > 1) return fail('A Color group needs cards of one suit.');
    if (cards.length < req.size) return fail('', true);
    const suit = naturals[0].suit;
    return { ok: true, suit, cards: cards.map((card) => ({ card, suit })) };
  }

  if (req.type === 'evens' || req.type === 'odds') {
    const wrong = naturals.find((c) => (c.num % 2 === 0) !== (req.type === 'evens'));
    if (wrong) return fail(parityReason(req.type));
    if (cards.length < req.size) return fail('', true);
    return { ok: true, cards: cards.map((card) => ({ card })) };
  }

  if (req.type === 'colorRun') {
    if (new Set(naturals.map((c) => c.suit)).size > 1) return fail('Color runs must all be one color.');
    const nums = naturals.map((c) => c.num);
    if (new Set(nums).size !== nums.length) return fail("A Color run can't repeat a number.");
    if (nums.length === 0) return fail('', true);
    const placement = runPlacement(nums, req.size, runStart, 'Color runs', 'Color run');
    if ('reason' in placement) return fail(placement.reason);
    if (cards.length < req.size) return fail('', true);
    const suit = naturals[0].suit;
    const start = placement.start;
    const wilds = cards.filter((c) => c.kind === 'wild');
    const placed: Placed[] = [];
    for (let n = start; n < start + req.size; n++) {
      const natural = naturals.find((c) => c.num === n);
      placed.push({ card: natural ?? wilds.pop()!, num: n, suit });
    }
    return { ok: true, num: start, suit, cards: placed };
  }

  const nums = naturals.map((c) => c.num);
  if (new Set(nums).size !== nums.length) return fail("A Run can't repeat a number.");
  if (nums.length > 0) {
    const placement = runPlacement(nums, req.size, runStart);
    if ('reason' in placement) return fail(placement.reason);
    if (cards.length < req.size) return fail('', true);
    const start = placement.start;
    const wilds = cards.filter((c) => c.kind === 'wild');
    const placed: Placed[] = [];
    for (let n = start; n < start + req.size; n++) {
      const natural = naturals.find((c) => c.num === n);
      placed.push({ card: natural ?? wilds.pop()!, num: n });
    }
    return { ok: true, num: start, cards: placed };
  }
  return fail('', true);
}

/** A card that can be read more than one way: a Twin, or the Flower of the Round. */
function isSpecial(card: Card, flower: number | undefined): boolean {
  return card.kind === 'num' && (card.alt !== undefined || isFlower(card, flower));
}

const numbersOf = (c: NumberCard): number[] => (c.alt === undefined ? [c.num] : [c.num, c.alt]);

/** Puts the cards into one way of building a group, with as many as possible as themselves. Null if they don't fit. */
function fill(o: GroupOption, cards: readonly Card[], flower: number | undefined): { slots: (Card | null)[]; naturals: number } | null {
  const { type, size } = o.req;
  const fits = (c: NumberCard, slot: number) => numbersOf(c).some((num) => slotAccepts(o, slot, num, c.suit));
  if (type !== 'run' && type !== 'colorRun') {
    let naturals = 0;
    for (const c of cards) {
      if (c.kind !== 'num') continue;
      if (fits(c, 0)) naturals++;
      else if (!isFlower(c, flower)) return null;
    }
    return naturals > 0 ? { slots: cards.slice(), naturals } : null;
  }
  const slots = new Array<Card | null>(size).fill(null);
  // Plain cards have one place each. Then each special card tries every place it could take.
  const nums = cards.filter((c) => c.kind === 'num').sort((a, b) => Number(isSpecial(a, flower)) - Number(isSpecial(b, flower)));
  let best: { slots: (Card | null)[]; naturals: number; loose: Card[] } | null = null;
  const place = (i: number, naturals: number, loose: Card[]) => {
    if (best && naturals + nums.length - i <= best.naturals) return;
    if (i === nums.length) { if (naturals > 0) best = { slots: slots.slice(), naturals, loose: loose.slice() }; return; }
    const c = nums[i];
    for (let k = 0; k < size; k++) {
      if (slots[k] || !fits(c, k)) continue;
      slots[k] = c;
      place(i + 1, naturals + 1, loose);
      slots[k] = null;
    }
    if (isFlower(c, flower)) place(i + 1, naturals, [...loose, c]);
  };
  place(0, 0, []);
  if (!best) return null;
  const found = best as { slots: (Card | null)[]; naturals: number; loose: Card[] };
  const wilds = [...found.loose, ...cards.filter((c) => c.kind === 'wild')];
  for (let k = 0; k < size && wilds.length > 0; k++) if (!found.slots[k]) found.slots[k] = wilds.shift()!;
  return found;
}

/** checkGroup for cards that include a Twin or the Flower of the Round: any reading of them that works will do. */
function checkSpecial(req: GroupReq, cards: readonly Card[], runStart: number | undefined, flower: number | undefined): GroupCheck {
  const fail = (reason: string, partial = false): GroupCheck => ({ ok: false, reason, partial });
  if (cards.length > req.size) return fail(`This group only takes ${req.size} cards.`);
  const isRun = req.type === 'run' || req.type === 'colorRun';
  let best: { o: GroupOption; slots: (Card | null)[]; naturals: number } | null = null;
  for (const o of groupOptions(req)) {
    if (isRun && runStart !== undefined && o.value !== runStart) continue;
    const got = fill(o, cards, flower);
    // On equal terms a run starts as high as it can, so that spare Wilds go on its high end, as always.
    if (got && (!best || got.naturals > best.naturals || (isRun && got.naturals === best.naturals && o.value >= best.o.value))) best = { o, ...got };
  }
  if (!best) {
    const plain = cards.map((c): Card => (isFlower(c, flower) ? { id: c.id, kind: 'wild' } : c.kind === 'num' ? { id: c.id, kind: 'num', num: c.num, suit: c.suit } : c));
    const why = checkGroup(req, plain, runStart);
    return fail(!why.ok && why.reason ? why.reason : "Those cards don't fit together.");
  }
  if (cards.length < req.size) return fail('', true);
  const { o, slots } = best as { o: GroupOption; slots: (Card | null)[] };
  const all = slots as Card[];
  if (req.type === 'set') return { ok: true, num: o.value, cards: all.map((card) => ({ card, num: o.value })) };
  if (req.type === 'color') return { ok: true, suit: o.suit, cards: all.map((card) => ({ card, suit: o.suit })) };
  if (req.type === 'colorRun') return { ok: true, num: o.value, suit: o.suit, cards: all.map((card, k) => ({ card, num: o.value + k, suit: o.suit })) };
  if (req.type === 'run') return { ok: true, num: o.value, cards: all.map((card, k) => ({ card, num: o.value + k })) };
  return { ok: true, cards: all.map((card) => ({ card })) };
}

/** Every plain card a special card can be read as, itself first. */
function readings(card: NumberCard, flower: number | undefined): Card[] {
  const out: Card[] = numbersOf(card).map((num) => ({ id: card.id, kind: 'num', num, suit: card.suit }));
  if (isFlower(card, flower)) out.push({ id: card.id, kind: 'wild' });
  return out;
}

export type HitCheck = { ok: true; ends: ('low' | 'high')[] } | { ok: false; reason: string };

/** Whether a card can join a laid group, and for runs which ends it can go on. */
export function checkHit(group: LaidGroup, card: Card, flower?: number): HitCheck {
  if (card.kind === 'skip') return { ok: false, reason: "Skips can't be used to hit." };
  if (card.kind === 'reverse' || card.kind === 'magpie') return { ok: false, reason: `${card.kind === 'reverse' ? 'Reverses' : 'Magpies'} can't be used to hit.` };
  if (card.kind === 'num' && isSpecial(card, flower)) {
    const checks = readings(card, flower).map((c) => checkHit(group, c));
    const ends = new Set(checks.flatMap((c) => (c.ok ? c.ends : [])));
    return checks.some((c) => c.ok) ? { ok: true, ends: [...ends] } : checks[0];
  }
  if (group.type === 'set') {
    if (card.kind === 'wild' || card.num === group.num) return { ok: true, ends: [] };
    return { ok: false, reason: `That Set is all ${group.num}s.` };
  }
  if (group.type === 'color') {
    if (card.kind === 'wild' || card.suit === group.suit) return { ok: true, ends: [] };
    return { ok: false, reason: 'That card is the wrong Color.' };
  }
  if (group.type === 'evens' || group.type === 'odds') {
    if (card.kind === 'wild' || (card.num % 2 === 0) === (group.type === 'evens')) return { ok: true, ends: [] };
    return { ok: false, reason: parityReason(group.type) };
  }
  const lo = group.cards[0].num!;
  const hi = group.cards[group.cards.length - 1].num!;
  const ends: ('low' | 'high')[] = [];
  const colored = group.type === 'colorRun';
  if (card.kind === 'wild') {
    if (hi < 12) ends.push('high');
    if (lo > 1) ends.push('low');
    if (ends.length === 0) return { ok: false, reason: `That ${colored ? 'Color run' : 'Run'} already spans 1 to 12.` };
    return { ok: true, ends };
  }
  if (colored) {
    if (card.suit !== group.suit) return { ok: false, reason: 'Color runs must all be one color.' };
    if (card.num === hi + 1) ends.push('high');
    if (card.num === lo - 1) ends.push('low');
    if (ends.length > 0) return { ok: true, ends };
    if (hi === 12 && card.num < lo) return { ok: false, reason: "Color runs can't go past 12." };
    if (lo === 1 && card.num > hi) return { ok: false, reason: "Color runs can't go below 1." };
    return { ok: false, reason: `That Color run needs a ${lo > 1 ? lo - 1 : hi + 1}${lo > 1 && hi < 12 ? ` or a ${hi + 1}` : ''}.` };
  }
  if (card.num === hi + 1) ends.push('high');
  if (card.num === lo - 1) ends.push('low');
  if (ends.length > 0) return { ok: true, ends };
  if (hi === 12 && card.num < lo) return { ok: false, reason: "Runs can't go past 12." };
  return { ok: false, reason: `That Run needs a ${lo > 1 ? lo - 1 : hi + 1}${lo > 1 && hi < 12 ? ` or a ${hi + 1}` : ''}.` };
}

export function placeHit(group: LaidGroup, card: Card, end?: 'low' | 'high'): void {
  if (group.type === 'set') { group.cards.push({ card, num: group.num }); return; }
  if (group.type === 'color') { group.cards.push({ card, suit: group.suit }); return; }
  if (group.type === 'evens' || group.type === 'odds') { group.cards.push({ card }); return; }
  const suit = group.type === 'colorRun' ? { suit: group.suit } : {};
  if (end === 'low') {
    const num = group.cards[0].num! - 1;
    group.cards.unshift({ card, num, ...suit });
    group.num = num;
  } else {
    group.cards.push({ card, num: group.cards[group.cards.length - 1].num! + 1, ...suit });
  }
}

/* ---------- Matching cards to Moonlit phases ---------- */

/** One way to fill a group: the value it builds on, and, for a color run or color group, its suit. */
export type GroupOption = { req: GroupReq; value: number; suit?: Suit };

const optionCache = new Map<string, GroupOption[]>();

/** Every way a requirement could be met. */
export function groupOptions(req: GroupReq): GroupOption[] {
  const key = `${req.type}:${req.size}`;
  const cached = optionCache.get(key);
  if (cached) return cached;
  const out: GroupOption[] = [];
  if (req.type === 'set') for (let n = 1; n <= 12; n++) out.push({ req, value: n });
  if (req.type === 'run') for (let s = 1; s + req.size - 1 <= 12; s++) out.push({ req, value: s });
  if (req.type === 'color') for (const suit of SUITS) out.push({ req, value: 0, suit });
  if (req.type === 'colorRun') for (let s = 1; s + req.size - 1 <= 12; s++) for (const suit of SUITS) out.push({ req, value: s, suit });
  if (req.type === 'evens' || req.type === 'odds') out.push({ req, value: 0 });
  optionCache.set(key, out);
  return out;
}

function slotAccepts(o: GroupOption, i: number, num: number, suit: Suit): boolean {
  switch (o.req.type) {
    case 'set': return num === o.value;
    case 'run': return num === o.value + i;
    case 'colorRun': return num === o.value + i && suit === o.suit;
    case 'color': return suit === o.suit;
    case 'evens': return num % 2 === 0;
    case 'odds': return num % 2 === 1;
  }
}

export type NaturalCard = { num: number; suit: Suit };

/**
 * Gives as many positions as possible a real card: the fewest Wilds a choice of groups can need. Then any group
 * left with no real card takes one from a group with more than one, since a group of nothing but Wilds isn't allowed.
 * Each position gets a card's index, or -1.
 */
export function matchSlots(cards: readonly NaturalCard[], combo: readonly GroupOption[]): { byGroup: number[][]; matched: number; groupsFilled: number } {
  const slotGroup: number[] = [];
  const slotIndex: number[] = [];
  combo.forEach((o, g) => { for (let i = 0; i < o.req.size; i++) { slotGroup.push(g); slotIndex.push(i); } });
  const cardOwner = new Array<number>(cards.length).fill(-1);
  const filled = new Array<number>(combo.length).fill(0);
  const seen = new Array<boolean>(cards.length);
  const take = (slot: number, canDrop: boolean): boolean => {
    const o = combo[slotGroup[slot]];
    for (let c = 0; c < cards.length; c++) {
      if (seen[c] || !slotAccepts(o, slotIndex[slot], cards[c].num, cards[c].suit)) continue;
      seen[c] = true;
      const held = cardOwner[c];
      if (held === -1 || (canDrop && filled[slotGroup[held]] > 1)) {
        if (held !== -1) filled[slotGroup[held]]--;
        cardOwner[c] = slot;
        filled[slotGroup[slot]]++;
        return true;
      }
      if (take(held, canDrop)) {
        filled[slotGroup[held]]--;
        cardOwner[c] = slot;
        filled[slotGroup[slot]]++;
        return true;
      }
    }
    return false;
  };
  let matched = 0;
  for (let slot = 0; slot < slotGroup.length; slot++) {
    seen.fill(false);
    if (take(slot, false)) matched++;
  }
  let at = 0;
  combo.forEach((o, g) => {
    for (let i = 0; i < o.req.size && filled[g] === 0; i++) {
      seen.fill(false);
      take(at + i, true);
    }
    at += o.req.size;
  });
  const byGroup = combo.map((o) => new Array<number>(o.req.size).fill(-1));
  cardOwner.forEach((slot, c) => { if (slot !== -1) byGroup[slotGroup[slot]][slotIndex[slot]] = c; });
  return { byGroup, matched: byGroup.reduce((n, g) => n + g.filter((c) => c !== -1).length, 0), groupsFilled: filled.filter((n) => n > 0).length };
}

/** Calls back with every combination of group options, skipping repeats of identical requirements in another order. */
export function forEachCombo(reqs: readonly GroupReq[], visit: (combo: GroupOption[]) => void, optionsFor: (req: GroupReq) => GroupOption[] = groupOptions): void {
  const combo: GroupOption[] = [];
  const walk = (i: number, floor: number) => {
    if (i === reqs.length) { visit(combo); return; }
    const opts = optionsFor(reqs[i]);
    const same = i + 1 < reqs.length && reqs[i + 1].type === reqs[i].type && reqs[i + 1].size === reqs[i].size;
    for (let k = floor; k < opts.length; k++) {
      combo.push(opts[k]);
      walk(i + 1, same ? k : 0);
      combo.pop();
    }
  };
  walk(0, 0);
}

/** The exact search behind Suggest and the bots for Moonlit phases: fewest Wilds, and a real card in every group. */
function findMoonlitArrangement(hand: readonly Card[], reqs: readonly GroupReq[]): GroupPlan[] | null {
  const wilds = hand.filter((c) => c.kind === 'wild');
  const naturals = hand.filter((c): c is NumberCard => c.kind === 'num');
  const needed = reqs.reduce((n, r) => n + r.size, 0);
  const num = new Array<number>(13).fill(0);
  const cell = new Map<string, number>();
  const suitCount = new Map<Suit, number>();
  let evensCount = 0;
  for (const c of naturals) {
    num[c.num]++;
    cell.set(`${c.num}${c.suit}`, (cell.get(`${c.num}${c.suit}`) ?? 0) + 1);
    suitCount.set(c.suit, (suitCount.get(c.suit) ?? 0) + 1);
    if (c.num % 2 === 0) evensCount++;
  }
  /** The most real cards a group could possibly hold, counting each card for every group it fits. */
  const most = (o: GroupOption): number => {
    const { type, size } = o.req;
    if (type === 'set') return Math.min(size, num[o.value]);
    if (type === 'color') return Math.min(size, suitCount.get(o.suit!) ?? 0);
    if (type === 'evens') return Math.min(size, evensCount);
    if (type === 'odds') return Math.min(size, naturals.length - evensCount);
    let n = 0;
    for (let k = 0; k < size; k++) n += type === 'run' ? Math.min(1, num[o.value + k]) : Math.min(1, cell.get(`${o.value + k}${o.suit}`) ?? 0);
    return n;
  };
  let best: { plan: GroupPlan[]; wildsUsed: number } | null = null;
  forEachCombo(reqs, (combo) => {
    if (best?.wildsUsed === 0) return;
    let bound = 0;
    for (const o of combo) {
      const m = most(o);
      if (m === 0) return;
      bound += m;
    }
    const fewest = needed - bound;
    if (fewest > wilds.length || (best && fewest >= best.wildsUsed)) return;
    const { byGroup, matched, groupsFilled } = matchSlots(naturals, combo);
    if (groupsFilled < reqs.length) return;
    const wildsUsed = needed - matched;
    if (wildsUsed > wilds.length || (best && wildsUsed >= best.wildsUsed)) return;
    let w = 0;
    const plan = byGroup.map((slots, gi): GroupPlan => {
      const cardIds = slots.map((c) => (c === -1 ? wilds[w++].id : naturals[c].id));
      const t = reqs[gi].type;
      return t === 'run' || t === 'colorRun' ? { cardIds, runStart: combo[gi].value } : { cardIds };
    });
    best = { plan, wildsUsed };
  });
  return best ? (best as { plan: GroupPlan[] }).plan : null;
}

type Spec = { type: GroupType; size: number; value: number };

/**
 * Finds a valid assignment of a hand to a phase's groups, using as few Wilds as possible.
 * Used by the Suggest button and by the bots, so it reads nothing but the hand it is given.
 */
export function findArrangement(hand: readonly Card[], phase: number, flower?: number): GroupPlan[] | null {
  const special = hand.filter((c): c is NumberCard => c.kind === 'num' && isSpecial(c, flower));
  if (special.length > 0) return findSpecialArrangement(hand, phase, flower, special);
  const reqs = PHASES[phase];
  if (isMoonlitPhase(phase)) return findMoonlitArrangement(hand, reqs);
  const wilds = hand.filter((c) => c.kind === 'wild');
  const naturals = hand.filter((c) => c.kind === 'num');

  const options = (req: GroupReq): Spec[] => {
    const out: Spec[] = [];
    if (req.type === 'set') for (let n = 1; n <= 12; n++) out.push({ type: 'set', size: req.size, value: n });
    if (req.type === 'run') for (let s = 1; s + req.size - 1 <= 12; s++) out.push({ type: 'run', size: req.size, value: s });
    if (req.type === 'color') for (let s = 0; s < 4; s++) out.push({ type: 'color', size: req.size, value: s });
    return out;
  };
  const SUIT_LIST: Suit[] = ['rose', 'moss', 'moonstone', 'honey'];

  const take = (spec: Spec, pool: Card[]): Card[] => {
    const got: Card[] = [];
    if (spec.type === 'set') {
      for (const c of pool) if (c.kind === 'num' && c.num === spec.value && got.length < spec.size) got.push(c);
    } else if (spec.type === 'color') {
      for (const c of pool) if (c.kind === 'num' && c.suit === SUIT_LIST[spec.value] && got.length < spec.size) got.push(c);
    } else {
      for (let n = spec.value; n < spec.value + spec.size; n++) {
        const c = pool.find((x) => x.kind === 'num' && x.num === n);
        if (c) got.push(c);
      }
    }
    return got;
  };

  let best: { plan: GroupPlan[]; wildsUsed: number } | null = null;
  const search = (i: number, pool: Card[], wildsLeft: number, plan: GroupPlan[]) => {
    if (i === reqs.length) {
      const wildsUsed = wilds.length - wildsLeft;
      if (!best || wildsUsed < best.wildsUsed) best = { plan: plan.map((p) => ({ ...p })), wildsUsed };
      return;
    }
    for (const spec of options(reqs[i])) {
      const got = take(spec, pool);
      if (got.length === 0) continue;
      const need = spec.size - got.length;
      if (need > wildsLeft) continue;
      const used = new Set(got.map((c) => c.id));
      const wildIds = wilds.slice(wilds.length - wildsLeft, wilds.length - wildsLeft + need).map((c) => c.id);
      const entry: GroupPlan = { cardIds: [...got.map((c) => c.id), ...wildIds] };
      if (spec.type === 'run') entry.runStart = spec.value;
      plan.push(entry);
      search(i + 1, pool.filter((c) => !used.has(c.id)), wildsLeft - need, plan);
      plan.pop();
    }
  };
  search(0, naturals, wilds.length, []);
  return best ? (best as { plan: GroupPlan[] }).plan : null;
}

/** The Wilds in this group that a card from a hand is the exact match for, under Wild Swap. */
export function swapsFor(group: LaidGroup, card: Card): number[] {
  if (card.kind !== 'num' || (group.type !== 'set' && group.type !== 'run' && group.type !== 'colorRun')) return [];
  return group.cards
    .filter((p) => p.card.kind === 'wild' && (p.num === card.num || (card.alt !== undefined && p.num === card.alt)) && (group.type !== 'colorRun' || p.suit === card.suit))
    .map((p) => p.card.id);
}

/**
 * Tries the hand with its Twins and flower cards read each way, until one reading holds the phase. Flower cards are
 * spent as Wilds first, which keeps real Wilds in hand, and as themselves only where a group has no other real card.
 */
function findSpecialArrangement(hand: readonly Card[], phase: number, flower: number | undefined, special: readonly NumberCard[]): GroupPlan[] | null {
  const flowers = special.filter((c) => isFlower(c, flower));
  const twins = special.filter((c) => !isFlower(c, flower));
  const plain = hand.filter((c) => !isSpecial(c, flower));
  // Which flower cards count as themselves: none, then one, then more.
  const masks = Array.from({ length: 1 << Math.min(flowers.length, 5) }, (_, m) => m)
    .sort((a, b) => a.toString(2).split('1').length - b.toString(2).split('1').length);
  // Two flower cards with the same numbers and color are interchangeable, and so are any two in a plain Run or Set.
  const tried = new Set<string>();
  for (const mask of masks) {
    const asWild: Card[] = [];
    const asSelf: Card[] = [];
    flowers.forEach((c, i) => {
      if ((mask >> i) & 1) asSelf.push({ id: c.id, kind: 'num', num: c.alt === flower ? c.alt! : c.num, suit: c.suit });
      else asWild.push({ id: c.id, kind: 'wild' });
    });
    const key = asSelf.map((c) => (c.kind === 'num' ? `${c.num}${c.suit}` : '')).sort().join();
    if (tried.has(key)) continue;
    tried.add(key);
    for (let t = 0; t < 1 << twins.length; t++) {
      const read = twins.map((c, i): Card => ({ id: c.id, kind: 'num', num: (t >> i) & 1 ? c.alt! : c.num, suit: c.suit }));
      const plan = findArrangement([...asWild, ...plain, ...asSelf, ...read], phase);
      if (plan) return plan;
    }
  }
  return null;
}
