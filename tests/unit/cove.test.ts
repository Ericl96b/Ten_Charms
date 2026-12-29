// Mermaid Cove: the Tide, the Current, fair play under both, and the map's progress, stars, rewards and Charms.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { COVE_BOT_IDS, decide } from '../../src/bots/profiles.ts';
import { COVE_STOPS, LINES, UNLOCKABLES } from '../../src/content.ts';
import { TIDE_TRIPS, createGame, step } from '../../src/engine/game.ts';
import { observe } from '../../src/engine/observation.ts';
import { phaseNumber, phaseSequence, phaseText } from '../../src/engine/phases.ts';
import { createRng, shuffle } from '../../src/engine/rng.ts';
import type { Card, GameState, MatchRules } from '../../src/engine/types.ts';
import {
  applyEvents, botsUnlocked, coveOpen, coveOpenedAt, covePlayStop, coveStars, coveWon, finishMatch, gladeStarsFor, isUnlocked, newTracker,
} from '../../src/meta/progress.ts';
import { defaultSave, exportCode, importCode, migrate, type CoveStopId, type SaveData, type SavedMatch } from '../../src/meta/save.ts';
import { n, ok, s, table, w } from './helpers.ts';

const SEED = 'ab'.repeat(16);
const low = (left = 9) => ({ tide: { high: false, left }, rules: { tide: 'low' } as MatchRules });
const high = (left = 9) => ({ tide: { high: true, left }, rules: { tide: 'low' } as MatchRules });

/** Draws and throws away a plain card, for whoever's turn it is. */
function quietTurn(state: GameState): void {
  if (state.stage === 'draw') ok(step(state, { type: 'draw', source: 'pile' }));
  const hand = state.players[state.current].hand;
  ok(step(state, { type: 'discard', cardId: (hand.find((c) => c.kind === 'num') ?? hand[0]).id, target: (state.current + 1) % state.playerCount }));
}

/** A match with no Skips in it, so every turn is a turn. */
function calm(playerCount: number, rules: MatchRules): GameState {
  const { state } = createGame({ playerCount, variant: 'cove', seed: SEED, rules });
  for (const p of state.players) p.hand = p.hand.map((c) => (c.kind === 'num' ? c : { ...n(3), id: c.id }));
  state.drawPile = state.drawPile.map((c) => (c.kind === 'num' ? c : { ...n(5), id: c.id }));
  state.players.forEach((p) => { p.pendingSkip = false; });
  return state;
}

const allIds = (state: GameState) => [...state.drawPile, ...state.discardPile, ...state.players.flatMap((p) => p.hand)].map((c) => c.id).sort((a, b) => a - b);

describe('the Tidal Phases', () => {
  test('are ten different phases, shown as Phase 1 to 10', () => {
    const list = phaseSequence('cove');
    assert.deepEqual(list.map(phaseNumber), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.equal(new Set(list.map(phaseText)).size, 10);
  });
});

describe('the Tide', () => {
  test('at low tide the second discard can be drawn, and the top one stays', () => {
    const [under, top] = [n(4), n(9)];
    const state = table(3, [], { ...low(), discardPile: [n(1), under, top] });
    ok(step(state, { type: 'draw', source: 'under' }));
    assert.ok(state.players[0].hand.some((c) => c.id === under.id));
    assert.equal(state.discardPile.at(-1)!.id, top.id);
    assert.equal(state.discardPile.length, 2);
  });

  test('at low tide the top discard can still be drawn', () => {
    const top = n(9);
    const state = table(3, [], { ...low(), discardPile: [n(1), top] });
    ok(step(state, { type: 'draw', source: 'discard' }));
    assert.ok(state.players[0].hand.some((c) => c.id === top.id));
  });

  test('a Skip can never be picked up, on top or second', () => {
    assert.equal(step(table(3, [], { ...low(), discardPile: [n(1), s()] }), { type: 'draw', source: 'discard' }).ok, false);
    assert.equal(step(table(3, [], { ...low(), discardPile: [s(), n(1)] }), { type: 'draw', source: 'under' }).ok, false);
  });

  test('at high tide neither discard can be drawn, and nothing moves', () => {
    for (const source of ['discard', 'under'] as const) {
      const state = table(3, [], { ...high(), discardPile: [n(1), n(4), n(9)] });
      const before = JSON.stringify(state);
      const r = step(state, { type: 'draw', source });
      assert.ok(!r.ok && /under water/.test(r.reason));
      assert.equal(JSON.stringify(state), before);
    }
  });

  test('without the Tide, only the top discard can be drawn', () => {
    assert.equal(step(table(3, [], { discardPile: [n(1), n(4)] }), { type: 'draw', source: 'under' }).ok, false);
  });

  test('it turns after every two trips round the table, at every table size', () => {
    for (const players of [2, 3, 4, 5, 6]) {
      for (const start of ['low', 'high'] as const) {
        const state = calm(players, { tide: start });
        const seen: boolean[] = [];
        for (let turn = 0; turn < players * TIDE_TRIPS * 2; turn++) { seen.push(state.tide!.high); quietTurn(state); }
        const trip = players * TIDE_TRIPS;
        assert.deepEqual(seen, [...Array(trip).fill(start === 'high'), ...Array(trip).fill(start !== 'high')], `${players} players from ${start}`);
      }
    }
  });

  test('everyone can see the tide, and the second discard only while it is low', () => {
    const under = n(4);
    const lowView = observe(table(3, [], { ...low(5), discardPile: [n(1), under, n(9)] }), 1);
    assert.deepEqual(lowView.tide, { high: false, left: 5 });
    assert.equal(lowView.discardUnder!.id, under.id);
    assert.ok(!('discardUnder' in observe(table(3, [], { ...high(), discardPile: [n(1), under, n(9)] }), 1)));
    assert.ok(!('tide' in observe(table(3, []), 1)));
  });
});

/** Plays quietly until the Current asks for cards. */
function untilCurrent(players: number): GameState {
  const state = calm(players, { tide: 'low', current: true });
  for (let i = 0; i < 100 && state.stage !== 'pass'; i++) quietTurn(state);
  assert.equal(state.stage, 'pass');
  return state;
}

describe('the Current', () => {
  test('runs as the tide comes in, and not as it goes out', () => {
    const state = calm(3, { tide: 'high', current: true });
    for (let i = 0; i < 6; i++) { assert.notEqual(state.stage, 'pass'); quietTurn(state); }
    assert.equal(state.tide!.high, false);
    assert.notEqual(state.stage, 'pass');
    for (let i = 0; i < 6; i++) quietTurn(state);
    assert.equal(state.tide!.high, true);
    assert.equal(state.stage, 'pass');
  });

  test('every card goes one seat to the left at once, and play goes on where it was', () => {
    const state = untilCurrent(5);
    const [turn, cards, sizes] = [state.current, allIds(state), state.players.map((p) => p.hand.length)];
    const given = state.players.map((p) => p.hand[0].id);
    given.forEach((cardId, seat) => {
      assert.equal(state.stage, 'pass', 'nothing moves until all have chosen');
      ok(step(state, { type: 'pass', seat, cardId }));
    });
    given.forEach((id, from) => {
      assert.ok(state.players[(from + 1) % 5].hand.some((c) => c.id === id), `seat ${from}`);
      assert.ok(!state.players[from].hand.some((c) => c.id === id));
    });
    assert.deepEqual(state.players.map((p) => p.hand.length), sizes);
    assert.deepEqual(allIds(state), cards);
    assert.equal(state.current, turn);
    assert.equal(state.stage, 'draw');
    assert.ok(!('passing' in state));
  });

  test("refuses a second choice, a card that isn't held, and a pass at any other time", () => {
    const state = untilCurrent(3);
    assert.equal(step(state, { type: 'pass', seat: 0, cardId: state.players[1].hand[0].id }).ok, false);
    ok(step(state, { type: 'pass', seat: 0, cardId: state.players[0].hand[0].id }));
    assert.equal(step(state, { type: 'pass', seat: 0, cardId: state.players[0].hand[1].id }).ok, false);
    const other = calm(3, { tide: 'low', current: true });
    assert.equal(step(other, { type: 'pass', seat: 0, cardId: other.players[0].hand[0].id }).ok, false);
  });

  test('nobody learns what anyone else passed, before or after', () => {
    const state = untilCurrent(4);
    const before = observe(state, 3);
    for (const seat of [0, 1, 2]) ok(step(state, { type: 'pass', seat, cardId: state.players[seat].hand[0].id }));
    assert.deepEqual(observe(state, 3), before, 'the others choosing changes nothing she can see');
    const secret = state.passing![0]!;
    ok(step(state, { type: 'pass', seat: 3, cardId: state.players[3].hand[0].id }));
    assert.ok(!JSON.stringify(observe(state, 3)).includes(`"id":${secret},`), 'a card passed between two others is not in the history');
  });
});

describe('fair play at the Cove', () => {
  test('rearranging every hidden card changes neither the observation nor any decision, on a turn or in the Current', () => {
    for (let trial = 0; trial < 24; trial++) {
      const passing = trial % 3 === 0;
      const state = passing ? untilCurrent(3) : calm(3, { tide: trial % 2 ? 'low' : 'high', current: true });
      if (!passing) for (let i = 0; i < 2 + (trial % 5); i++) if (state.stage !== 'pass') quietTurn(state);
      const seat = passing ? trial % 2 : state.current;
      const before = observe(state, seat);
      const altered: GameState = JSON.parse(JSON.stringify(state));
      const others = altered.players.filter((_, i) => i !== seat);
      const pool: Card[] = [...altered.drawPile, ...others.flatMap((p) => p.hand)];
      shuffle(pool, createRng('d4'.repeat(16), trial));
      for (const p of others) p.hand = pool.splice(0, p.hand.length);
      altered.drawPile = pool;
      altered.matchSeed = 'e5'.repeat(16);
      altered.roundSeed = 'f6'.repeat(16);
      assert.deepEqual(observe(altered, seat), before);
      for (const id of COVE_BOT_IDS) assert.deepEqual(decide(id, observe(altered, seat), () => 0.42), decide(id, before, () => 0.42), `${id} reacted to hidden state`);
    }
  });

  test('every Cove player passes a card they hold, and keeps a Wild when there is anything else', () => {
    const state = untilCurrent(3);
    state.players[1].hand[0] = { ...w(), id: state.players[1].hand[0].id };
    for (const id of COVE_BOT_IDS) {
      const a = decide(id, observe(state, 1), () => 0.42);
      assert.ok(a.type === 'pass' && a.seat === 1, id);
      const card = state.players[1].hand.find((c) => c.id === a.cardId);
      assert.ok(card && card.kind !== 'wild', id);
    }
  });
});

function saveWith(...won: CoveStopId[]): SaveData {
  const save = defaultSave();
  save.campaign.won = [true, true, true, true, true];
  save.glade.winOrder = ['g1', 'a1', 'a2', 'g2', 'g3'];
  save.cove.winOrder = won;
  return save;
}

function coveMatch(id: CoveStopId, rounds: number, humanWins: boolean): SavedMatch {
  const def = COVE_STOPS.find((x) => x.id === id)!;
  const { state } = createGame({ playerCount: def.lineup.length + 1, variant: 'cove', seed: 'aa'.repeat(16), rules: { tide: def.tide } });
  state.round = rounds;
  state.winners = humanWins ? [0] : [1];
  state.stage = 'matchOver';
  return { game: state, lineup: def.lineup.slice(), mode: { kind: 'cove', stop: id }, back: 'rose-lattice', cloth: 'blush-gingham', boss: false, ui: { order: [], sort: 'number', slots: [], roundShown: 0 }, tracker: newTracker(), botTurns: [] };
}

describe('the Cove opens', () => {
  const open = (save: SaveData) => COVE_STOPS.filter((x) => coveOpenedAt(save, x) !== null).map((x) => x.id);

  test('only once Lunaria is beaten, and then at Shelby', () => {
    const save = saveWith();
    assert.equal(coveOpen(save), true);
    assert.deepEqual(open(save), ['c1']);
    save.glade.winOrder = ['g1', 'a1', 'a2', 'g2'];
    assert.equal(coveOpen(save), false);
    assert.deepEqual(open(save), []);
    assert.equal(covePlayStop(save), null);
  });

  test('either shore leads to the bridges, and they lead to Marisol', () => {
    assert.deepEqual(open(saveWith('c1')), ['c1', 'l1', 'r1']);
    assert.deepEqual(open(saveWith('c1', 'l1')), ['c1', 'l1', 'l2', 'r1']);
    assert.ok(open(saveWith('c1', 'l1', 'l2')).includes('c2'));
    assert.ok(open(saveWith('c1', 'r1', 'r2')).includes('c2'));
    assert.ok(!open(saveWith('c1', 'r1', 'r2')).includes('c3'));
    assert.ok(open(saveWith('c1', 'r1', 'r2', 'c2')).includes('c3'));
  });

  test('the Play button follows the stop opened last, and goes when all are won', () => {
    assert.equal(covePlayStop(saveWith()), 'c1');
    assert.equal(covePlayStop(saveWith('c1')), 'l1');
    assert.equal(covePlayStop(saveWith('c1', 'r1')), 'r2');
    assert.equal(covePlayStop(saveWith('c1', 'l1', 'l2')), 'c2');
    assert.equal(covePlayStop(saveWith('c1', 'l1', 'l2', 'c2', 'c3')), 'r1');
    assert.equal(covePlayStop(saveWith('c1', 'l1', 'l2', 'r1', 'r2', 'c2', 'c3')), null);
  });

  test("Marisol's table is the fullest, with Captain Barnaby at it", () => {
    const boss = COVE_STOPS.find((x) => x.id === 'c3')!;
    assert.deepEqual(boss.lineup, ['otto', 'marisol', 'finn', 'barnaby']);
    for (const x of COVE_STOPS) {
      assert.equal(x.format, `${x.lineup.length + 1} players`, x.id);
      assert.ok(x.lineup.includes(x.featured), x.id);
      if (x !== boss) assert.ok(x.lineup.length < boss.lineup.length, x.id);
    }
  });
});

describe('Cove stars, rewards and Charms', () => {
  test('a win records the stop, its best stars and rounds; a loss records nothing', () => {
    const c1 = COVE_STOPS[0];
    const save = saveWith();
    finishMatch(save, coveMatch('c1', 9, false));
    assert.equal(JSON.stringify(save.cove), JSON.stringify({ winOrder: [], stars: {}, bestRounds: {} }));
    finishMatch(save, coveMatch('c1', c1.stars.two + 1, true));
    assert.deepEqual([save.cove.winOrder, save.cove.stars.c1], [['c1'], 1]);
    finishMatch(save, coveMatch('c1', c1.stars.three, true));
    finishMatch(save, coveMatch('c1', c1.stars.two + 4, true));
    assert.deepEqual([save.cove.winOrder, save.cove.stars.c1, save.cove.bestRounds.c1], [['c1'], 3, c1.stars.three]);
    assert.equal(coveStars(save), 3);
    assert.deepEqual(save.glade.stars, {}, 'the other maps are untouched');
  });

  test('every stop has star targets, three harder than two', () => {
    for (const x of COVE_STOPS) {
      assert.ok(x.stars.three < x.stars.two, x.id);
      assert.deepEqual([x.stars.three, x.stars.two, x.stars.two + 1].map((r) => gladeStarsFor(x, r)), [3, 2, 1], x.id);
    }
  });

  test('every stop has a reward, and the Mermaid Scale cloth takes all 21 stars', () => {
    const rewards = UNLOCKABLES.filter((u) => u.req.kind === 'cove');
    assert.deepEqual([...new Set(rewards.map((u) => (u.req as { stop: string }).stop))].sort(), COVE_STOPS.map((x) => x.id).sort());
    for (const u of rewards) {
      const { stop } = u.req as { stop: CoveStopId };
      assert.equal(isUnlocked(saveWith(), u.id), false, u.id);
      assert.equal(isUnlocked(saveWith(stop), u.id), true, u.id);
    }
    const save = saveWith();
    save.cove.stars = Object.fromEntries(COVE_STOPS.map((x) => [x.id, 3]));
    assert.equal(isUnlocked(save, 'mermaid-scale'), true);
    save.cove.stars.c3 = 2;
    assert.equal(isUnlocked(save, 'mermaid-scale'), false);
  });

  test('Both Shores needs all four shore stops, and Tidecaller needs Marisol', () => {
    const save = saveWith('c1', 'l1', 'l2', 'r1');
    finishMatch(save, coveMatch('c1', 12, true));
    assert.ok(!save.charms.includes('both-shores'));
    finishMatch(save, coveMatch('r2', 12, true));
    assert.ok(save.charms.includes('both-shores') && !save.charms.includes('tidecaller'));
    finishMatch(save, coveMatch('c3', 20, true));
    assert.ok(coveWon(save, 'c3') && save.charms.includes('tidecaller'));
  });

  test('Beachcomber is for her own second discard, not a bot\'s', () => {
    const save = saveWith();
    const match = coveMatch('c1', 1, false);
    applyEvents(save, match, [{ type: 'draw', seat: 1, source: 'under', card: n(4) }]);
    assert.ok(!save.charms.includes('beachcomber'));
    applyEvents(save, match, [{ type: 'draw', seat: 0, source: 'under', card: n(4) }]);
    assert.ok(save.charms.includes('beachcomber'));
  });

  test('Cove players join Free Play as their stops open, Marisol once beaten', () => {
    assert.ok(botsUnlocked(saveWith()).includes('shelby') && !botsUnlocked(saveWith()).includes('otto'));
    assert.ok(botsUnlocked(saveWith('c1')).includes('otto') && botsUnlocked(saveWith('c1')).includes('finn'));
    assert.ok(!botsUnlocked(saveWith('c1', 'l1', 'l2', 'c2')).includes('marisol'));
    assert.ok(botsUnlocked(saveWith('c1', 'l1', 'l2', 'c2', 'c3')).includes('marisol'));
  });

  test('every Cove player has something to say, and never the same line as another', () => {
    const all = COVE_BOT_IDS.flatMap((id) => Object.values(LINES[id]));
    for (const id of COVE_BOT_IDS) assert.ok(Object.values(LINES[id]).length >= 6, id);
    assert.equal(new Set(all).size, all.length);
  });
});

describe('the Cove in a save', () => {
  test('Backup and Restore round-trip it, and a save from before it starts with nothing won', () => {
    const save = saveWith('c1', 'r1');
    save.cove.stars = { c1: 3, r1: 1 };
    save.cove.bestRounds = { c1: 10, r1: 16 };
    assert.deepEqual(importCode(exportCode(save))!.cove, save.cove);
    const { cove, ...older } = JSON.parse(JSON.stringify(save));
    void cove;
    assert.deepEqual(migrate(older).cove, { winOrder: [], stars: {}, bestRounds: {} });
  });

  test('a match waiting on the Current is kept exactly', () => {
    const save = saveWith('c1');
    const match = coveMatch('c3', 2, false);
    match.game = untilCurrent(5);
    ok(step(match.game, { type: 'pass', seat: 1, cardId: match.game.players[1].hand[0].id }));
    save.match = match;
    assert.deepEqual(migrate(JSON.parse(JSON.stringify(save))).match, JSON.parse(JSON.stringify(match)));
  });
});
