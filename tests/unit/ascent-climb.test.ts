// The new Tower's climb: how sets are drawn, how floors settle, and what stays hers.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  ascentRules, buy, clearsFloor, currentTry, drawSet, endAscent, goalText, greetingOf, isGuardianStep, mendHeart, mendState, plantPacket,
  settleFloor, startAscent, stepOf, tableOf, takeMedallion, waitingGuardians,
} from '../../src/meta/ascent.ts';
import { FIRST_GUARDIANS, GUARDIANS, RULE_IDS, TABLE_POOLS, type GuardianId } from '../../src/meta/ascent-data.ts';
import { ascentOf, defaultAscent, defaultSave, type AscentClimb, type SaveData } from '../../src/meta/save.ts';
import type { GameState } from '../../src/engine/types.ts';

const seedOf = (i: number, pad = '9') => i.toString(16).padStart(32, pad);
const won = { cleared: true, place: 1, phases: 3 };
const lost = { cleared: false, place: 3, phases: 1 };
function climbing(i = 1): { save: SaveData; climb: AscentClimb } {
  const save = defaultSave();
  return { save, climb: startAscent(save, seedOf(i)) };
}

describe('a set of ten floors', () => {
  test('has two tables or more of each size, seats from its pool, and its Guardian only at the top', () => {
    for (let i = 0; i < 400; i++) {
      const a = defaultAscent();
      a.totals.climbs = 1;
      const tier = 1 + (i % 5);
      const set = drawSet(a, tier, seedOf(i));
      assert.equal(set.tables.length, 10);
      for (const size of [1, 2, 3]) assert.ok(set.tables.filter((t) => t.length === size).length >= 2, `size ${size}`);
      const pool = TABLE_POOLS[Math.min(tier, 4) - 1];
      set.tables.forEach((t, k) => {
        assert.equal(new Set(t).size, t.length);
        assert.equal(t.includes(set.guardian), k === 9);
        for (const b of t) assert.ok(b === set.guardian || pool.includes(b));
        assert.ok(!t.includes('sable'));
      });
    }
  });

  test('table sizes come out near 35, 35 and 30 in a hundred', () => {
    const count = [0, 0, 0];
    for (let i = 0; i < 3000; i++) { const a = defaultAscent(); a.totals.climbs = 1; for (const t of drawSet(a, 2, seedOf(i, '4')).tables) count[t.length - 1]++; }
    assert.ok(count[0] > count[2] && count[1] > count[2], String(count));
  });

  test('the very first floor of her very first climb has one opponent', () => {
    for (let i = 0; i < 100; i++) assert.equal(climbing(i).climb.set.tables[0].length, 1);
  });

  test('the rule sets all come round before any repeats, across climbs, and never twice running', () => {
    const save = defaultSave();
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) { seen.push(startAscent(save, seedOf(i)).set.rule); endAscent(save, 0); }
    for (let i = 0; i < 40; i += 4) assert.deepEqual(seen.slice(i, i + 4).sort(), RULE_IDS.slice().sort());
    for (let i = 1; i < 40; i++) assert.notEqual(seen[i], seen[i - 1]);
  });

  test('losing a floor keeps the table, the rule and the Guardian, and draws new phases', () => {
    const { save, climb } = climbing();
    const first = currentTry(save, seedOf(50)).phases;
    assert.deepEqual(currentTry(save, seedOf(51)).phases, first, 'looking again draws nothing');
    const set = JSON.stringify(climb.set);
    settleFloor(save, lost, 0, seedOf(3));
    assert.equal(JSON.stringify(climb.set), set);
    assert.equal(climb.attempt, null);
  });
});

/** Climbs straight up, winning everything, and lists the Guardians met. */
function guardiansMet(save: SaveData, sets: number, seed: number): GuardianId[] {
  const climb = startAscent(save, seedOf(seed));
  const met: GuardianId[] = [];
  while (met.length < sets) {
    const { guardian } = tableOf(climb);
    if (guardian) met.push(guardian);
    settleFloor(save, won, 0, seedOf(seed * 1000 + climb.floor));
    if (climb.offer?.kind === 'packet') plantPacket(save, climb.offer.ids[0]);
    else takeMedallion(save, null);
  }
  endAscent(save, 0);
  return met;
}

describe('the Guardians\' shuffle', () => {
  test('no one returns until all are beaten, even across climbs, and then Pip wakes up', () => {
    for (let i = 0; i < 40; i++) {
      const save = defaultSave();
      const met = [...guardiansMet(save, 2, i * 7 + 1), ...guardiansMet(save, 3, i * 7 + 2), ...guardiansMet(save, 1, i * 7 + 3)];
      assert.deepEqual(met.slice(0, 5).sort(), FIRST_GUARDIANS.slice().sort());
      assert.equal(met[5], 'pip');
      const second = guardiansMet(save, 6, i * 7 + 4);
      assert.deepEqual(second.slice().sort(), [...FIRST_GUARDIANS, 'pip'].sort());
      assert.notEqual(second[0], 'pip', 'nobody twice running');
    }
  });

  test('one she lost to waits for the others, but can come back', () => {
    const a = defaultAscent();
    a.beaten = ['nightshade', 'lunaria', 'hoot'];
    a.lastFaced = 'marisol';
    for (let i = 0; i < 30; i++) assert.equal(drawSet(a, 1, seedOf(i)).guardian, 'marigold');
    a.beaten.push('marigold');
    assert.equal(drawSet(a, 1, seedOf(2)).guardian, 'marisol');
    assert.deepEqual(waitingGuardians(a), ['marisol']);
  });

  test('each brings a crown and their own trick, on top of the set\'s rule', () => {
    const { climb } = climbing();
    climb.floor = 10;
    for (const g of Object.keys(GUARDIANS) as GuardianId[]) {
      climb.set.guardian = g;
      climb.set.tables[9] = ['lumi', g];
      const r = ascentRules(climb);
      assert.equal(r.crownSeat, 2);
      assert.equal(r[climb.set.rule], true);
      assert.deepEqual([r.veil, r.fog, r.current, r.prize, r.openBook, r.awakeSeat !== undefined].map(Boolean), ['nightshade', 'lunaria', 'marisol', 'marigold', 'hoot', 'pip'].map((x) => x === g));
    }
    climb.floor = 9;
    assert.equal(ascentRules(climb).crownSeat, undefined);
  });
});

describe('clearing a floor', () => {
  const end = (rows: [number, number][], winners: number[]) => ({ winners, players: rows.map(([d, score]) => ({ completed: Array(d).fill(1), score })) }) as unknown as GameState;
  test('one opponent must be beaten; with more, the top two go up; a Guardian must be behind her', () => {
    assert.equal(clearsFloor(end([[2, 10], [3, 50]], [1]), null), false);
    assert.equal(clearsFloor(end([[3, 10], [1, 50]], [0]), null), true);
    assert.equal(clearsFloor(end([[2, 10], [3, 50], [1, 5]], [1]), null), true);
    assert.equal(clearsFloor(end([[1, 10], [3, 50], [2, 5], [2, 7]], [1]), null), false);
    assert.equal(clearsFloor(end([[2, 10], [3, 50], [1, 5]], [1]), 2), true);
    assert.equal(clearsFloor(end([[2, 10], [3, 50], [1, 5]], [1]), 1), false);
    assert.equal(clearsFloor(end([[2, 10], [3, 50], [2, 10]], [1]), 2), true, 'a tie is hers');
  });

  test('the goal says which', () => {
    assert.equal(goalText(1, null), 'Win this floor');
    assert.equal(goalText(3, null), 'Finish in the top two');
    assert.equal(goalText(1, 'pip'), 'Beat Pip Wide Awake');
    assert.equal(goalText(2, 'marisol'), 'Finish ahead of Queen Marisol');
  });
});

describe('settling a floor', () => {
  test('petals: phases, clearing, first place, the Guardian and the Ribbon, paid once', () => {
    const { save, climb } = climbing();
    const a = ascentOf(save);
    assert.equal(settleFloor(save, won, 0, seedOf(1)).petals.total, 6);
    assert.equal(settleFloor(save, { cleared: true, place: 2, phases: 2 }, 0, seedOf(2)).petals.total, 4);
    assert.equal(settleFloor(save, lost, 0, seedOf(3)).petals.total, 1);
    climb.medallions = ['ribbon'];
    climb.floor = 10;
    const top = settleFloor(save, won, 0, seedOf(4));
    assert.equal(top.petals.total, 12);
    assert.equal(a.petals, 23);
    assert.equal(climb.run.petals, 23);
  });

  test('three losses end the climb and keep the petals; the Pillow takes the first', () => {
    const { save, climb } = climbing();
    climb.medallions = ['pillow', 'raft'];
    const first = settleFloor(save, lost, 0, seedOf(1));
    assert.ok(first.pillow && first.heartsAfter === 3);
    assert.deepEqual(climb.medallions, ['raft']);
    settleFloor(save, lost, 0, seedOf(2));
    settleFloor(save, lost, 0, seedOf(3));
    const last = settleFloor(save, lost, 5, seedOf(4));
    assert.ok(last.end && last.end.newBest && last.end.floor === 1);
    const a = ascentOf(save);
    assert.equal(a.climb, null);
    assert.equal(a.petals, 4);
    assert.deepEqual(a.history, [{ floor: 1, endedAt: 5, newBest: true }]);
  });

  test('medallions come after floors 3, 6 and 9, packets and a heart after the Guardian', () => {
    const { save, climb } = climbing();
    const offers: (string | null)[] = [];
    climb.hearts = 2;
    for (let f = 1; f <= 10; f++) {
      assert.equal(isGuardianStep(climb.floor), f === 10);
      const r = settleFloor(save, won, 0, seedOf(f));
      offers.push(climb.offer?.kind ?? null);
      if (climb.offer?.kind === 'medallion') {
        assert.equal(new Set(climb.offer.ids).size, 3);
        for (const m of climb.offer.ids) assert.ok(!climb.medallions.includes(m) && !['acorn', 'thimble', 'shell', 'lily'].includes(m));
        takeMedallion(save, climb.offer.ids[0]);
      }
      assert.equal(r.heartBack, f === 10);
    }
    assert.deepEqual(offers, [null, null, 'medallion', null, null, 'medallion', null, null, 'medallion', 'packet']);
    assert.equal(climb.hearts, 3);
    assert.equal(climb.set.tier, 2);
    assert.equal(stepOf(climb.floor), 1);
    assert.ok(climb.offer?.kind === 'packet' && !climb.offer.ids.includes(climb.packets[0]) && !climb.offer.ids.includes('magpie'));
  });

  test('once every packet she owns is planted, a Guardian pays five petals instead', () => {
    const { save, climb } = climbing();
    climb.packets = ['reverse', 'twin', 'seedling'];
    climb.floor = 10;
    const r = settleFloor(save, won, 0, seedOf(1));
    assert.equal(r.planted, 5);
    assert.equal(climb.offer, null);
    assert.equal(ascentOf(save).petals, r.petals.total + 5);
  });

  test('a fourth medallion means putting one back, or no thanks', () => {
    const { save, climb } = climbing();
    climb.medallions = ['raft', 'carrot', 'bubble'];
    climb.offer = { kind: 'medallion', ids: ['pillow', 'ribbon'] };
    assert.equal(takeMedallion(save, 'pillow'), false);
    assert.equal(takeMedallion(save, 'shell', 'raft'), false);
    assert.equal(takeMedallion(save, 'pillow', 'raft'), true);
    assert.deepEqual(climb.medallions, ['carrot', 'bubble', 'pillow']);
    climb.offer = { kind: 'medallion', ids: ['raft'] };
    assert.equal(takeMedallion(save, null), true);
    assert.equal(climb.medallions.length, 3);
  });
});

describe('Guardians remember', () => {
  test('first, then by who won, and every fifth meeting', () => {
    const a = defaultAscent();
    assert.equal(greetingOf(a, 'hoot'), 'first');
    a.met.hoot = { met: 1, beaten: 1, last: 'her' };
    assert.equal(greetingOf(a, 'hoot'), 'sheWon');
    a.met.hoot = { met: 2, beaten: 1, last: 'them' };
    assert.equal(greetingOf(a, 'hoot'), 'theyWon');
    for (const met of [4, 9]) { a.met.hoot.met = met; assert.equal(greetingOf(a, 'hoot'), 'fifth'); }
  });
  test('a retry is another meeting', () => {
    const { save, climb } = climbing();
    climb.floor = 10;
    const g = climb.set.guardian;
    settleFloor(save, lost, 0, seedOf(1));
    assert.deepEqual(ascentOf(save).met[g], { met: 1, beaten: 0, last: 'them' });
    settleFloor(save, won, 0, seedOf(2));
    assert.deepEqual(ascentOf(save).met[g], { met: 2, beaten: 1, last: 'her' });
  });
});

describe('Sable\'s stall', () => {
  test('sells each thing once, only for petals she has', () => {
    const save = defaultSave();
    ascentOf(save).petals = 30;
    assert.equal(buy(save, 'cat', 40), false);
    assert.equal(buy(save, 'magpie', 15), true);
    assert.equal(buy(save, 'magpie', 15), false);
    assert.equal(ascentOf(save).petals, 15);
  });
  test('mends one heart a climb', () => {
    const { save, climb } = climbing();
    const a = ascentOf(save);
    a.petals = 100;
    assert.equal(mendState(a), 'full');
    climb.hearts = 1;
    assert.equal(mendHeart(save), true);
    assert.deepEqual([climb.hearts, a.petals], [2, 70]);
    assert.equal(mendState(a), 'used');
    assert.equal(mendHeart(save), false);
  });
});
