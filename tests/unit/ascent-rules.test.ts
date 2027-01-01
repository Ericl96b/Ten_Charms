// The new Tower's rules, one at a time and together: cards, rule sets, Guardians' tricks and medallions.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { cardPoints, createDeck, packetCards } from '../../src/engine/cards.ts';
import { carrotCard, createGame, medallionReady, nextRound, nextSeat, openStall, standings, step } from '../../src/engine/game.ts';
import { observe } from '../../src/engine/observation.ts';
import { PHASES, RAFT_OFFSET, TOWER_POOL, checkGroup, checkHit, findArrangement, phaseFor } from '../../src/engine/phases.ts';
import type { Action, Card, GameState, LaidGroup, MatchRules, NumberCard, Packet } from '../../src/engine/types.ts';
import { auditCards } from '../../src/sim/ascent.ts';
import { n, ok, s, table, w } from './helpers.ts';

let id = 5000;
const reverse = (): Card => ({ id: id++, kind: 'reverse' });
const magpie = (): Card => ({ id: id++, kind: 'magpie' });
const seedling = (num = 1): NumberCard => ({ id: id++, kind: 'num', num, suit: 'moss', growing: true });
const twin = (num: number, suit: NumberCard['suit'] = 'rose'): NumberCard => ({ id: id++, kind: 'num', num, alt: num + 1, suit });
const no = (state: GameState, action: Action, why: RegExp) => { const r = step(state, action); assert.ok(!r.ok, 'expected a refusal'); assert.match(r.reason, why); };
const at = (count: number, hands: Card[][], rules: MatchRules, over: Partial<GameState> = {}) => table(count, hands, { rules, ...(rules.medallions ? { used: [] } : {}), ...over });
const deal = (rules: MatchRules, seed = '5e'.repeat(16), playerCount = 3) => createGame({ playerCount, variant: 'tower', phases: [1, 2, 4], seed, rules }).state;

/** Ends the round as it stands, with seat 0 going out. */
function endRound(state: GameState): void {
  state.current = 0;
  state.stage = 'play';
  const keep = state.players[0].hand[0];
  state.discardPile.push(...state.players[0].hand.slice(1));
  state.players[0].hand = [keep];
  ok(step(state, { type: 'discard', cardId: keep.id }));
  assert.equal(state.stage, 'roundOver');
}

describe('the deck', () => {
  test('the classic deck never changes, and packets always bring the same four cards', () => {
    assert.equal(createDeck().length, 108);
    assert.deepEqual(createDeck([]), createDeck());
    const all: Packet[] = ['magpie', 'seedling', 'twin', 'reverse'];
    const deck = createDeck(all);
    assert.deepEqual(deck.slice(0, 108), createDeck());
    assert.deepEqual(deck.map((c) => c.id), Array.from({ length: 124 }, (_, i) => i));
    for (const p of all) assert.deepEqual(createDeck([p]).slice(108), packetCards(p));
  });

  test('points: 15 for a Reverse or Magpie, a Twin by its higher number, a Seedling by its number', () => {
    assert.equal(cardPoints(reverse()), 15);
    assert.equal(cardPoints(magpie()), 15);
    assert.equal(cardPoints(twin(8)), 5);
    assert.equal(cardPoints(twin(11)), 10);
    assert.equal(cardPoints(seedling(9)), 5);
    assert.equal(cardPoints(seedling(10)), 10);
  });
});

describe('Reverse', () => {
  const packets: Packet[] = ['reverse'];
  test('turns the direction for everyone, and back again', () => {
    const r1 = reverse(), r2 = reverse();
    const state = at(4, [[r1, n(4)], [n(5), n(6)], [n(5), n(6)], [r2, n(6)]], { packets }, { stage: 'play', dir: 1 });
    ok(step(state, { type: 'discard', cardId: r1.id }));
    assert.equal(state.dir, -1);
    assert.equal(state.current, 3);
    assert.equal(nextSeat(state, 0), 3);
    ok(step(state, { type: 'draw', source: 'pile' }));
    ok(step(state, { type: 'discard', cardId: r2.id }));
    assert.equal(state.current, 0);
  });

  test('with two at the table, the same player goes again', () => {
    const r = reverse();
    const state = at(2, [[r, n(4)], [n(5), n(6)]], { packets }, { stage: 'play', dir: 1 });
    ok(step(state, { type: 'discard', cardId: r.id }));
    assert.equal(state.current, 0);
    assert.equal(state.stage, 'draw');
  });

  test('as the last card it simply goes out, and it can never be picked up, laid down or hit', () => {
    const r = reverse();
    const state = at(3, [[r], [n(5)], [n(6)]], { packets }, { stage: 'play', dir: 1 });
    ok(step(state, { type: 'discard', cardId: r.id }));
    assert.equal(state.stage, 'roundOver');
    const next = at(3, [], { packets }, { discardPile: [n(2), reverse()] });
    no(next, { type: 'draw', source: 'discard' }, /Reverses can't be picked up/);
    const group: LaidGroup = { id: 1, owner: 0, type: 'set', num: 5, cards: [] };
    assert.ok(!checkHit(group, reverse()).ok);
    assert.ok(!checkGroup({ type: 'set', size: 3 }, [n(5), n(5), reverse()]).ok);
  });

  test('skips follow the direction, and every round starts clockwise', () => {
    const sk = s();
    const state = at(3, [[sk, n(4)], [n(5)], [n(6)]], { packets }, { stage: 'play', dir: -1 });
    ok(step(state, { type: 'discard', cardId: sk.id, target: 2 }));
    assert.equal(state.current, 1, 'seat 2 came next and was skipped');
    endRound(state);
    nextRound(state);
    assert.equal(state.dir, 1);
  });
});

describe('Twin', () => {
  test('counts as either number in a group, a hit and a search', () => {
    assert.ok(checkGroup({ type: 'set', size: 3 }, [n(3), n(3), twin(2)]).ok);
    assert.ok(checkGroup({ type: 'set', size: 3 }, [n(2), n(2), twin(2)]).ok);
    assert.ok(!checkGroup({ type: 'set', size: 3 }, [n(2), n(3), twin(2)]).ok);
    const run = checkGroup({ type: 'run', size: 4 }, [n(4), twin(5), n(6), n(7)]);
    assert.ok(run.ok && run.num === 4);
    const set: LaidGroup = { id: 1, owner: 0, type: 'set', num: 6, cards: [] };
    assert.ok(checkHit(set, twin(5)).ok);
    assert.ok(!checkHit(set, twin(8)).ok);
    const hand = [n(4), twin(5), n(7), n(8), twin(8, 'honey'), n(10), n(11), n(1), n(1), n(1)];
    const run7 = Object.keys(PHASES).map(Number).find((p) => p <= 10 && PHASES[p].length === 1 && PHASES[p][0].type === 'run' && PHASES[p][0].size === 7)!;
    assert.equal(findArrangement(hand, run7), null, 'the 6 and 9 must come from Twins, but 4 to 10 needs both and one is 5 or 6');
    assert.ok(findArrangement([...hand, n(5)], run7));
  });

  test('a run with a Twin at either end may hit both ends when it fits both', () => {
    const run: LaidGroup = { id: 1, owner: 0, type: 'run', num: 3, cards: [3, 4, 5].map((num) => ({ card: n(num), num })) };
    const low = checkHit(run, twin(1));
    assert.ok(low.ok && low.ends.includes('low'));
    const high = checkHit(run, twin(5));
    assert.ok(high.ok && high.ends.includes('high'));
  });
});

describe('Seedling', () => {
  const packets: Packet[] = ['seedling'];
  test('grows at the start of its holder\'s turn, stops at 12, and never in anyone else\'s', () => {
    const a = seedling(1), b = seedling(12), c = seedling(4);
    const state = at(2, [[a, b, n(3)], [c, n(3)]], { packets }, { current: 1, stage: 'play' });
    const given = state.players[1].hand[1];
    ok(step(state, { type: 'discard', cardId: given.id }));
    assert.deepEqual(state.players[0].hand.filter((x) => x.kind === 'num' && x.growing).map((x) => (x as NumberCard).num), [2, 12]);
    assert.equal((state.players[1].hand[0] as NumberCard).num, 4);
    assert.equal(a.num, 1, 'the card seen earlier is untouched');
  });

  test('starts again from 1 when discarded, and keeps its number when laid down', () => {
    const a = seedling(7);
    const state = at(2, [[a, n(3)], [n(4)]], { packets }, { stage: 'play' });
    ok(step(state, { type: 'discard', cardId: a.id }));
    const top = state.discardPile[state.discardPile.length - 1] as NumberCard;
    assert.equal(top.id, a.id);
    assert.equal(top.num, 1);
    const b = seedling(6);
    const second = at(2, [[b, n(3)], [n(4)]], { packets }, { stage: 'play' });
    second.players[0].laidDown = true;
    second.groups = [{ id: 1, owner: 0, type: 'set', num: 6, cards: [{ card: n(6), num: 6 }] }];
    ok(step(second, { type: 'hit', cardId: b.id, groupId: 1 }));
    assert.equal((second.groups[0].cards[1].card as NumberCard).num, 6);
  });
});

describe('Magpie', () => {
  const packets: Packet[] = ['magpie'];
  test('fetches a card from the last five discards instead of drawing, and goes under the pile', () => {
    const m = magpie(), want = n(7), old = n(8);
    const state = at(2, [[m, n(1)], [n(2)]], { packets }, { discardPile: [old, want, n(1), s(), n(3), n(4)] });
    no(state, { type: 'magpie', cardId: m.id, takeId: old.id }, /last 5/);
    no(state, { type: 'magpie', cardId: m.id, takeId: state.discardPile[3].id }, /number cards and Wilds/);
    ok(step(state, { type: 'magpie', cardId: m.id, takeId: want.id }));
    assert.equal(state.stage, 'play');
    assert.equal(state.discardPile[0].id, m.id);
    assert.ok(state.players[0].hand.some((c) => c.id === want.id));
    assert.ok(!state.players[0].hand.some((c) => c.id === m.id));
    no(state, { type: 'magpie', cardId: m.id, takeId: old.id }, /instead of drawing/);
  });

  test('reaches through high tide and past the stall, but not under the Veil', () => {
    const m = magpie(), rose = n(7, 'rose'), moss = n(7, 'moss');
    const over = { discardPile: [rose, moss], stall: [n(1), n(2), n(3)], tide: { high: true, left: 3 }, veilSuit: 'rose' as const };
    const state = at(2, [[m, n(1)], [n(2)]], { packets, market: true, veil: true, tide: 'high' }, over);
    no(state, { type: 'magpie', cardId: m.id, takeId: rose.id }, /Moths/);
    ok(step(state, { type: 'magpie', cardId: m.id, takeId: moss.id }));
  });
});

describe('Wild Swap', () => {
  const run = (wild: Card): LaidGroup => ({ id: 1, owner: 1, type: 'run', num: 3, cards: [{ card: n(3), num: 3 }, { card: wild, num: 4 }, { card: n(5), num: 5 }] });
  test('takes the exact card, once a turn, before or after laying down', () => {
    const wild = w(), four = n(4), three = n(3);
    const state = at(2, [[four, three, n(9)], [n(2)]], { swap: true, crownSeat: 1, crownName: 'Hoot' }, { groups: [run(wild)] });
    no(state, { type: 'swapWild', cardId: four.id, groupId: 1, wildId: wild.id }, /draw first/);
    ok(step(state, { type: 'draw', source: 'pile' }));
    no(state, { type: 'swapWild', cardId: three.id, groupId: 1, wildId: wild.id }, /exact card/);
    ok(step(state, { type: 'swapWild', cardId: four.id, groupId: 1, wildId: wild.id }));
    assert.equal(state.groups[0].cards[1].card.id, four.id);
    assert.ok(state.players[0].hand.some((c) => c.id === wild.id));
    state.groups.push({ ...run(w()), id: 2 });
    const second = n(4);
    state.players[0].hand.push(second);
    no(state, { type: 'swapWild', cardId: second.id, groupId: 2, wildId: state.groups[1].cards[1].card.id }, /one Wild each turn/);
  });

  test('a Color run needs the color too, and Color groups, Evens and Odds never swap', () => {
    const wild = w(), rose = n(4, 'rose'), moss = n(4, 'moss');
    const group: LaidGroup = { id: 1, owner: 1, type: 'colorRun', num: 3, suit: 'moss', cards: [{ card: n(3, 'moss'), num: 3, suit: 'moss' }, { card: wild, num: 4, suit: 'moss' }] };
    const state = at(2, [[rose, moss], [n(2)]], { swap: true }, { groups: [group], stage: 'play' });
    no(state, { type: 'swapWild', cardId: rose.id, groupId: 1, wildId: wild.id }, /exact card/);
    ok(step(state, { type: 'swapWild', cardId: moss.id, groupId: 1, wildId: wild.id }));
    const w2 = w(), m2 = n(4, 'moss');
    const color = at(2, [[m2], [n(2)]], { swap: true }, { stage: 'play', groups: [{ id: 1, owner: 1, type: 'color', suit: 'moss', cards: [{ card: w2, suit: 'moss' }] }] });
    no(color, { type: 'swapWild', cardId: m2.id, groupId: 1, wildId: w2.id }, /exact card/);
  });

  test('is refused where the rule is off', () => {
    const wild = w(), four = n(4);
    no(at(2, [[four], [n(2)]], {}, { groups: [run(wild)], stage: 'play' }), { type: 'swapWild', cardId: four.id, groupId: 1, wildId: wild.id }, /can't be taken here/);
  });
});

describe('Flower of the Round', () => {
  test('blooms a different number every round for twelve rounds, the same for the same match', () => {
    const state = deal({ flower: true });
    const seen = [state.flowerNum!];
    for (let i = 0; i < 11; i++) { endRound(state); nextRound(state); seen.push(state.flowerNum!); }
    assert.equal(new Set(seen).size, 12);
    assert.equal(deal({ flower: true }).flowerNum, seen[0]);
  });

  test('a flower card is a Wild where its own number does not fit', () => {
    assert.ok(checkGroup({ type: 'set', size: 3 }, [n(5), n(5), n(8)], undefined, 8).ok);
    assert.ok(!checkGroup({ type: 'set', size: 3 }, [n(5), n(5), n(8)], undefined, 7).ok);
    const run = checkGroup({ type: 'run', size: 4 }, [n(3), n(8), n(5), n(6)], undefined, 8);
    assert.ok(run.ok && run.cards.find((p) => p.num === 4)!.card.kind === 'num');
    const natural = checkGroup({ type: 'run', size: 4 }, [n(8), n(7), w(), n(6)], undefined, 8);
    assert.ok(natural.ok && (natural.cards.find((p) => p.num === 8)!.card as NumberCard).num === 8, 'it takes its own place when that is free');
    assert.ok(checkHit({ id: 1, owner: 0, type: 'set', num: 2, cards: [] }, n(8), 8).ok);
  });

  test('a group still needs one real card, and a set of the flower number has them', () => {
    assert.ok(checkGroup({ type: 'set', size: 3 }, [n(8), n(8), n(8)], undefined, 8).ok);
    assert.ok(!checkGroup({ type: 'set', size: 3 }, [w(), w(), w()], undefined, 8).ok);
    const colors = checkGroup({ type: 'color', size: 3 }, [n(8, 'rose'), n(8, 'moss'), n(2, 'moss')], undefined, 8);
    assert.ok(colors.ok && colors.suit === 'moss');
  });

  test('every plan the search finds is one the table accepts, and it never misses an easy one', () => {
    let found = 0;
    for (let i = 0; i < 400; i++) {
      const state = deal({ flower: true, packets: ['twin', 'seedling'] }, i.toString(16).padStart(32, '7'));
      for (const phase of [TOWER_POOL[i % TOWER_POOL.length], TOWER_POOL[(i * 7 + 3) % TOWER_POOL.length]]) {
        for (const p of state.players) {
          const hand = [...p.hand, ...state.drawPile.slice(0, 2)];
          const plan = findArrangement(hand, phase, state.flowerNum);
          if (!plan) continue;
          found++;
          plan.forEach((g, k) => {
            const check = checkGroup(PHASES[phase][k], g.cardIds.map((x) => hand.find((c) => c.id === x)!), g.runStart, state.flowerNum);
            assert.ok(check.ok, `phase ${phase} group ${k}`);
          });
        }
      }
    }
    assert.ok(found > 200, `${found} plans`);
  });
});

describe('Market Stall', () => {
  test('sets out three cards, refills in place, and shuts the discards', () => {
    const state = deal({ market: true });
    assert.equal(state.stall!.length, 3);
    no(state, { type: 'draw', source: 'discard' }, /while the stall is open/);
    const [, middle] = state.stall!;
    const next = state.drawPile[0];
    ok(step(state, { type: 'draw', source: 'stall', cardId: middle.id }));
    assert.equal(state.stall![1].id, next.id);
    assert.ok(state.players[1].hand.some((c) => c.id === middle.id) || state.players[state.current].hand.some((c) => c.id === middle.id));
    assert.equal(auditCards(state), null);
  });

  test('offers even a Skip, never a veiled card, and runs down when nothing is left', () => {
    const skip = s(), rose = n(5, 'rose');
    const state = at(2, [[n(1), n(1)], [n(2), n(2)]], { market: true, veil: true }, { stall: [skip, rose], veilSuit: 'rose', drawPile: [], discardPile: [n(4)] });
    no(state, { type: 'draw', source: 'stall', cardId: rose.id }, /Moths/);
    ok(step(state, { type: 'draw', source: 'stall', cardId: skip.id }));
    assert.deepEqual(state.stall!.map((c) => c.id), [rose.id]);
  });

  test('is under water at high tide while the draw pile lasts', () => {
    const state = at(2, [], { market: true, tide: 'high' }, { stall: [n(1), n(2), n(3)], tide: { high: true, left: 3 } });
    assert.deepEqual(openStall(state), []);
    no(state, { type: 'draw', source: 'stall', cardId: state.stall![0].id }, /under water/);
    state.tide!.high = false;
    assert.equal(openStall(state).length, 3);
    ok(step(state, { type: 'draw', source: 'stall', cardId: state.stall![0].id }));
  });
});

describe('Parting Gift', () => {
  test('everyone passes one card to the next player before the first turn of every round', () => {
    const state = deal({ gift: true });
    assert.equal(state.stage, 'pass');
    const gifts = state.players.map((p) => p.hand[0]);
    gifts.forEach((c, seat) => ok(step(state, { type: 'pass', seat, cardId: c.id })));
    gifts.forEach((c, seat) => assert.ok(state.players[(seat + 1) % 3].hand.some((x) => x.id === c.id)));
    assert.equal(state.stage, 'draw');
    endRound(state);
    nextRound(state);
    assert.equal(state.stage, 'pass');
  });

  test('a passed card is no longer face up, and the gift and the Current never fall together', () => {
    const state = deal({ gift: true, openBook: true, tide: 'high', current: true });
    const [first] = state.openIds![0];
    state.players.forEach((p, seat) => ok(step(state, { type: 'pass', seat, cardId: seat === 0 ? first : p.hand[9].id })));
    assert.ok(!state.openIds!.flat().includes(first));
    assert.equal(state.stage, 'draw', 'the first turn came straight after the gift');
    assert.equal(observe(state, 2).twists!.open![1].some((c) => c.id === first), false);
  });
});

describe('Guardians\' tricks', () => {
  test('Moth Veil: one color a round stays in the discards', () => {
    const state = deal({ veil: true });
    assert.ok(state.veilSuit);
    state.discardPile.push(n(5, state.veilSuit));
    no(state, { type: 'draw', source: 'discard' }, /Moths/);
    state.discardPile.push(w());
    ok(step(state, { type: 'draw', source: 'discard' }));
  });

  test('Prize Wild: the first to lay down starts the next round with it, and one fewer card dealt', () => {
    const state = deal({ prize: true });
    const prize = state.prize!;
    state.current = 1;
    state.stage = 'play';
    const phase = state.players[1].phase!;
    state.players[1].hand = PHASES[phase].flatMap((r, k) => Array.from({ length: r.size }, () => n(k + 4))).concat(n(1));
    ok(step(state, { type: 'layDown', groups: findArrangement(state.players[1].hand, phase)! }));
    assert.equal(state.prize, null);
    endRound(state);
    nextRound(state);
    assert.ok(state.players[1].hand.some((c) => c.id === prize.id));
    for (const p of state.players) assert.equal(p.hand.length, 10);
    assert.notEqual(state.prize!.id, prize.id, 'another one is on display');
    assert.equal(auditCards(state), null);
  });

  test('Open Book: two dealt cards each are public until they leave the hand', () => {
    const state = deal({ openBook: true });
    const seen = observe(state, 0).twists!.open!;
    assert.deepEqual(seen.map((c) => c.length), [2, 2, 2]);
    const seat = state.current;
    ok(step(state, { type: 'draw', source: 'pile' }));
    ok(step(state, { type: 'discard', cardId: state.openIds![seat][0], ...(seen[seat][0].kind === 'skip' ? { target: (seat + 1) % 3 } : {}) }));
    assert.equal(observe(state, 0).twists!.open![seat].length, 1);
  });

  test('Too Much Cocoa: every third turn is a double turn', () => {
    const state = at(2, [Array.from({ length: 10 }, () => n(2)), Array.from({ length: 10 }, () => n(3))], { awakeSeat: 1 }, { cocoa: 3, drawPile: Array.from({ length: 40 }, () => n(4)) });
    const order: number[] = [];
    for (let i = 0; i < 12; i++) {
      order.push(state.current);
      ok(step(state, { type: 'draw', source: 'pile' }));
      ok(step(state, { type: 'discard', cardId: state.players[state.current].hand[0].id }));
    }
    assert.deepEqual(order, [0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0]);
  });
});

describe('medallions', () => {
  const only = (...medallions: NonNullable<MatchRules['medallions']>) => ({ medallions });
  test('Raft: Runs and Color runs need one fewer, never under three, and only for seat 0', () => {
    for (const p of TOWER_POOL) {
      PHASES[p].forEach((r, k) => {
        const mine = PHASES[phaseFor(only('raft'), 0, p)][k];
        const run = r.type === 'run' || r.type === 'colorRun';
        assert.equal(mine.size, run ? Math.max(3, r.size - 1) : r.size);
      });
      assert.equal(phaseFor(only('raft'), 1, p), p);
      assert.equal(phaseFor(only('carrot'), 0, p), p);
    }
    assert.ok(Object.keys(PHASES).map(Number).every((p) => p < RAFT_OFFSET || PHASES[p - RAFT_OFFSET]));
  });

  test('Carrot: takes back her own last discard, once a round, if no one has', () => {
    const mine = n(7), state = at(2, [[mine, n(1), n(2)], [n(3), n(4)]], only('carrot'), { stage: 'play' });
    ok(step(state, { type: 'discard', cardId: mine.id }));
    ok(step(state, { type: 'draw', source: 'pile' }));
    ok(step(state, { type: 'discard', cardId: state.players[1].hand[0].id }));
    assert.equal(carrotCard(state)!.id, mine.id);
    ok(step(state, { type: 'useMedallion', id: 'carrot' }));
    assert.equal(state.stage, 'play');
    assert.ok(state.players[0].hand.some((c) => c.id === mine.id));
    assert.equal(medallionReady(state, 'carrot'), false);
  });

  test('Spectacles: shows her the top card, and no one else ever learns of it', () => {
    const state = at(2, [], only('spectacles'));
    const top = state.drawPile[0].id;
    const before = JSON.stringify(observe(state, 1));
    const r = ok(step(state, { type: 'useMedallion', id: 'spectacles' }));
    assert.ok(r.events.some((e) => e.type === 'medallion' && e.cards?.[0].id === top));
    assert.equal(state.peeked, top);
    assert.equal(JSON.stringify(observe(state, 1)), before);
    ok(step(state, { type: 'draw', source: 'pile' }));
    assert.equal(state.peeked, undefined);
  });

  test('Bubble: her leftover cards cost half, rounded up, and no one else\'s', () => {
    const last = n(1), state = at(2, [[n(5), n(5), n(5)], [last]], only('bubble'), { current: 1, stage: 'play' });
    ok(step(state, { type: 'discard', cardId: last.id }));
    assert.deepEqual(state.lastRound!.points, [8, 0]);
  });

  test('Thimble: the first Skip aimed at her each round misses, and the next one lands', () => {
    const a = s(), b = s(), state = at(3, [[n(1), n(2)], [a, n(3), n(4)], [b, n(5), n(6)]], only('thimble'), { current: 1, stage: 'play' });
    ok(step(state, { type: 'discard', cardId: a.id, target: 0 }));
    assert.equal(state.players[0].pendingSkip, false);
    ok(step(state, { type: 'draw', source: 'pile' }));
    ok(step(state, { type: 'discard', cardId: b.id, target: 0 }));
    assert.equal(state.current, 1, 'this one skipped her');
  });

  test('Shell: trades a card for the top of the draw pile, and hers goes to the bottom', () => {
    const give = seedling(6), state = at(2, [[give, n(1)], [n(2)]], only('shell'));
    const top = state.drawPile[0].id;
    ok(step(state, { type: 'useMedallion', id: 'shell', cardId: give.id }));
    assert.ok(state.players[0].hand.some((c) => c.id === top));
    const bottom = state.drawPile[state.drawPile.length - 1] as NumberCard;
    assert.deepEqual([bottom.id, bottom.num], [give.id, 1]);
    assert.equal(state.stage, 'draw', 'she still draws');
  });

  test('Lily Pad: two cards, one kept, the other to the bottom', () => {
    const state = at(2, [], only('lily'));
    const [a, b] = state.drawPile;
    ok(step(state, { type: 'useMedallion', id: 'lily' }));
    no(state, { type: 'draw', source: 'pile' }, /one of the two/);
    assert.equal(observe(state, 1).twists!.lily, undefined);
    ok(step(state, { type: 'lilyPick', cardId: b.id }));
    assert.ok(state.players[0].hand.some((c) => c.id === b.id));
    assert.equal(state.drawPile[state.drawPile.length - 1].id, a.id);
    assert.equal(state.stage, 'play');
  });

  test('Acorn: keeps one leftover card, alongside a Prize Wild if she has both', () => {
    const state = deal({ ...only('acorn'), prize: true, packets: ['seedling'] });
    state.players[0].prizeWild = state.prize!;
    state.prize = null;
    state.current = 1;
    state.stage = 'play';
    const last = state.players[1].hand[0];
    state.discardPile.push(...state.players[1].hand.slice(1));
    state.players[1].hand = [last];
    ok(step(state, { type: 'discard', cardId: last.id }));
    const keep = state.players[0].hand[3];
    ok(step(state, { type: 'keepCard', cardId: keep.id }));
    nextRound(state);
    const hand = state.players[0].hand;
    assert.equal(hand.length, 10);
    assert.ok(hand.some((c) => c.id === keep.id) && hand.some((c) => c.id >= 124));
    assert.equal(auditCards(state), null);
  });

  test('they belong to seat 0, work once a round, and come back with the next', () => {
    const state = at(2, [], only('spectacles', 'lily'), { current: 1 });
    no(state, { type: 'useMedallion', id: 'spectacles' }, /isn't ready/);
    state.current = 0;
    ok(step(state, { type: 'useMedallion', id: 'spectacles' }));
    no(state, { type: 'useMedallion', id: 'spectacles' }, /isn't ready/);
    no(state, { type: 'useMedallion', id: 'carrot' }, /isn't ready/);
    endRound(state);
    nextRound(state);
    assert.deepEqual(state.used, []);
  });
});

describe('standings', () => {
  const of = (rows: [number, number][], winners: number[]) => standings({ winners, players: rows.map(([done, score]) => ({ completed: Array.from({ length: done }, (_, i) => i), score })) as GameState['players'] });
  test('phases first, then the lower score, with ties in her favor', () => {
    assert.deepEqual(of([[2, 50], [3, 90], [2, 40], [1, 0]], [1]), [1, 2, 0, 3]);
    assert.deepEqual(of([[2, 50], [3, 90], [2, 50]], [1]), [1, 0, 2]);
  });
  test('whoever won by going out stays ahead on equal numbers', () => {
    assert.deepEqual(of([[3, 20], [3, 20]], [1]), [1, 0]);
    assert.deepEqual(of([[3, 20], [3, 20]], [0, 1]), [0, 1]);
  });
});
