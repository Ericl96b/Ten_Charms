// How any bot copes with the newer rules and cards. It settles what only those rules bring, and otherwise shows
// the bot's own profile a plain version of the table, so everyone keeps their own way of playing.
import {
  checkHit, findArrangement, isFlower, isPlain, swapsFor,
  type Action, type Card, type LaidGroup, type Observation, type Twists,
} from './rules.ts';
import { discardsInPile, evaluate, plus, simpleUnseen, tally, type Unseen } from './analysis.ts';

/** A draw that only widens the odds is worth it from about this many extra cards. */
const STALL_OUTS = 4;
const REACH = 5;

const veiled = (t: Twists, c: Card) => t.veil !== undefined && c.kind === 'num' && c.suit === t.veil;
const canHit = (groups: readonly LaidGroup[], c: Card) => groups.some((g) => checkHit(g, c).ok);

/** The groups this seat may add to. */
function openGroups(obs: Observation): LaidGroup[] {
  return obs.crownSeat === undefined || obs.crownSeat === obs.seat ? obs.groups : obs.groups.filter((g) => g.owner !== obs.crownSeat);
}

/** The plain cards this one could count as: a flower is a Wild, and a Twin is either of its numbers. */
function readings(c: Card, flower: number | undefined): Card[] {
  if (isFlower(c, flower)) return [{ id: c.id, kind: 'wild' }];
  if (c.kind !== 'num' || c.alt === undefined) return [c];
  return [c.num, c.alt].map((num) => ({ id: c.id, kind: 'num', num, suit: c.suit }));
}

/** Picks one reading for each card, one Twin at a time, keeping whichever helps the hand most. */
function plainHand(obs: Observation, u: Unseen): Card[] {
  const { flower } = obs.twists!;
  const down = obs.players[obs.seat].laidDown;
  const groups = openGroups(obs);
  const hand = obs.hand.filter((c) => isPlain(c) || c.kind === 'skip').map((c) => readings(c, flower)[0]);
  obs.hand.forEach((c) => {
    const both = readings(c, flower);
    if (both.length < 2) return;
    const at = hand.findIndex((x) => x.id === c.id);
    let best = -Infinity, pick = both[0];
    for (const option of both) {
      hand[at] = option;
      const v = down ? Number(canHit(groups, option)) : evaluate(tally(hand), obs.ownPhase ?? 1, u).score;
      if (v > best) { best = v; pick = option; }
    }
    hand[at] = pick;
  });
  return hand;
}

/** The same reading, for showing her which of her own cards work together. */
export function plainOwnHand(obs: Observation): Card[] {
  return plainHand(obs, simpleUnseen(obs.hand, obs.twists));
}

/** How much a card would help this hand: thousands for each card closer to laying down, then the extra chances. */
function worth(obs: Observation, hand: readonly Card[], u: Unseen, card: Card): number {
  if (!isPlain(card)) return -1;
  const options = readings(card, obs.twists!.flower);
  if (obs.players[obs.seat].laidDown) return options.some((c) => canHit(openGroups(obs), c)) ? 1000 : -1;
  const t = tally(hand);
  const phase = obs.ownPhase ?? 1;
  const now = evaluate(t, phase, u);
  return Math.max(...options.map((c) => {
    const then = evaluate(plus(t, c), phase, u);
    return (now.missing - then.missing) * 1000 + (c.kind === 'wild' ? 500 : 0) + then.outs - now.outs;
  }));
}

function bestOf(cards: readonly Card[], value: (c: Card) => number): { card: Card; value: number } | null {
  let best: { card: Card; value: number } | null = null;
  for (const card of cards) { const v = value(card); if (!best || v > best.value) best = { card, value: v }; }
  return best;
}

/** The table as a profile understands it: plain cards only, and face-up hands remembered like pickups. */
function plainView(obs: Observation, hand: Card[], u: Unseen): Observation {
  const t = obs.twists!;
  const plainTop = (c: Card | null | undefined): Card | null => {
    if (!c || (!isPlain(c) && c.kind !== 'skip') || veiled(t, c)) return null;
    return bestOf(readings(c, t.flower), (x) => worth(obs, hand, u, x))!.card;
  };
  const view: Observation = { ...obs, hand, discardTop: plainTop(obs.discardTop) };
  if (obs.discardUnder !== undefined) view.discardUnder = plainTop(obs.discardUnder);
  const seen = (t.open ?? []).flatMap((cards, seat) => (seat === obs.seat ? [] : cards.filter((c) => c.kind === 'num').map((card) => ({ kind: 'pickup' as const, seat, card }))));
  if (seen.length > 0) view.history = [...seen, { kind: 'pass', seat: -1, card: null }, ...obs.history];
  return view;
}

function drawing(obs: Observation, hand: Card[], u: Unseen, play: (view: Observation) => Action): Action {
  const t = obs.twists!;
  const value = (c: Card) => worth(obs, hand, u, c);
  if (t.lily) return { type: 'lilyPick', cardId: bestOf(t.lily, value)!.card.id };
  const magpie = obs.hand.find((c) => c.kind === 'magpie');
  if (magpie) {
    const fetch = bestOf(discardsInPile(obs).slice(-REACH).filter((c) => isPlain(c) && !veiled(t, c)), value);
    if (fetch && fetch.value >= 500) return { type: 'magpie', cardId: magpie.id, takeId: fetch.card.id };
  }
  if (t.stall) {
    const pick = bestOf(t.stall.cards.filter((c) => t.stall!.open.includes(c.id)), value);
    if (pick && (pick.value >= STALL_OUTS || obs.drawCount === 0)) return { type: 'draw', source: 'stall', cardId: pick.card.id };
    return { type: 'draw', source: 'pile' };
  }
  return play(plainView(obs, hand, u));
}

/** A trade worth making: a spare card, or one that leaves the hand closer, for a Wild on the table. */
function swapFor(obs: Observation, hand: readonly Card[], u: Unseen): Action | null {
  if (!obs.twists!.swap?.ready) return null;
  const down = obs.players[obs.seat].laidDown;
  const phase = obs.ownPhase ?? 1;
  const before = down ? null : evaluate(tally(hand), phase, u);
  const groups = openGroups(obs);
  for (const group of obs.groups) {
    for (const card of obs.hand) {
      const [wildId] = swapsFor(group, card);
      if (wildId === undefined || isFlower(card, obs.twists!.flower)) continue;
      if (down) {
        if (!canHit(groups, card) && groups.length > 0) return { type: 'swapWild', cardId: card.id, groupId: group.id, wildId };
        continue;
      }
      const traded = hand.map((c): Card => (c.id === card.id ? { id: wildId, kind: 'wild' } : c));
      const after = evaluate(tally(traded), phase, u);
      if (after.missing <= before!.missing) return { type: 'swapWild', cardId: card.id, groupId: group.id, wildId };
    }
  }
  return null;
}

/** How close to going out a player looks. In the fog, being down is all there is to see. */
function danger(obs: Observation, seat: number): number {
  const p = obs.players[seat];
  return p.laidDown && !p.pendingSkip ? 20 - Math.min(10, p.cardCount ?? 5) : 0;
}

function playing(obs: Observation, hand: Card[], u: Unseen, play: (view: Observation) => Action): Action {
  const t = obs.twists!;
  const swap = swapFor(obs, hand, u);
  if (swap) return swap;
  const me = obs.players[obs.seat];
  const special = obs.hand.some((c) => readings(c, t.flower)[0] !== c);
  if (!me.laidDown && special) {
    // The plain view reads each card one way only. If the phase needs another reading, lay it down from here.
    const exact = findArrangement(obs.hand, obs.ownPhase ?? 1, t.flower);
    if (exact && !findArrangement(hand, obs.ownPhase ?? 1)) return { type: 'layDown', groups: exact };
  }
  const reverse = obs.hand.find((c) => c.kind === 'reverse');
  const magpie = obs.hand.find((c) => c.kind === 'magpie');
  if (hand.length === 0) return { type: 'discard', cardId: (reverse ?? magpie!).id };
  const action = play(plainView(obs, hand, u));
  if (action.type !== 'discard' || obs.hand.length === 1) return action;
  if (reverse) {
    const before = (2 * obs.seat - t.next + obs.playerCount) % obs.playerCount;
    if (obs.playerCount === 2 || me.laidDown || danger(obs, t.next) > danger(obs, before)) return { type: 'discard', cardId: reverse.id };
  }
  if (magpie && me.laidDown) return { type: 'discard', cardId: magpie.id };
  // A profile that saw one card left had no one to aim at, but the cards it couldn't see mean the round goes on.
  if (action.target === undefined && obs.hand.find((c) => c.id === action.cardId)?.kind === 'skip') {
    const target = obs.players.find((p) => p.seat !== obs.seat && !p.pendingSkip);
    if (target) return { ...action, target: target.seat };
  }
  return action;
}

/** A move at a table with any of the new rules. `play` is the bot's own profile. */
export function decideWithTwists(obs: Observation, play: (view: Observation) => Action): Action {
  const u = simpleUnseen([], obs.twists);
  const hand = plainHand(obs, u);
  if (obs.stage === 'pass') return hand.length > 0 ? play(plainView(obs, hand, u)) : { type: 'pass', seat: obs.seat, cardId: obs.hand[0].id };
  return obs.stage === 'draw' ? drawing(obs, hand, u, play) : playing(obs, hand, u, play);
}
