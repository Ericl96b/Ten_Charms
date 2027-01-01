// A player updates to the new Tower. Nothing they have may change, above all the classic Tower's climb and records, and
// Backup & Restore must carry the new one.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { startAscent, currentTry, settleFloor } from '../../src/meta/ascent.ts';
import { SCHEMA, ascentOf, defaultAscent, exportCode, importCode, migrate } from '../../src/meta/save.ts';
import { endClimb, floorResult } from '../../src/meta/tower.ts';

const FIXTURES = 'tests/fixtures/pre-ascent';
const names = readdirSync(FIXTURES).filter((f) => f.endsWith('.json')).map((f) => f.replace('.json', ''));
const fixture = (name: string): Record<string, any> => JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), 'utf8'));

describe('saves made before the new Tower', () => {
  test('every prepared save is here, on the schema that stays', () => {
    assert.deepEqual(names.sort(), ['between-floors', 'guardian-floor', 'maps-complete', 'mid-floor', 'no-tower']);
    assert.equal(SCHEMA, 3);
    for (const name of names) assert.equal(fixture(name).schema, 3);
  });

  for (const name of names) {
    test(`${name}: loads byte for byte, and only gains the new Tower when it is asked for`, () => {
      const before = fixture(name);
      const after = migrate(fixture(name));
      assert.equal(JSON.stringify(after), JSON.stringify(before));
      assert.deepEqual(ascentOf(after), defaultAscent());
      const { ascent, ...rest } = after;
      assert.ok(ascent);
      assert.deepEqual(rest, before);
    });
  }

  test('a classic climb carries on and ends as it always did, with a new one under way beside it', () => {
    const save = migrate(fixture('between-floors'));
    startAscent(save, 'ab'.repeat(16));
    const classic = JSON.stringify(save.tower);
    currentTry(save, 'cd'.repeat(16));
    settleFloor(save, { cleared: true, place: 1, phases: 3 }, 0, 'ef'.repeat(16));
    assert.equal(JSON.stringify(save.tower), classic);
    const mine = JSON.stringify(save.ascent);
    assert.equal(floorResult(save, false).heartsAfter, 1);
    assert.equal(endClimb(save, 0).oldBest, fixture('between-floors').tower.best);
    assert.equal(JSON.stringify(save.ascent), mine);
  });

  test('an old backup code still imports, with every record', () => {
    const save = importCode(readFileSync(join(FIXTURES, 'maps-complete-code.txt'), 'utf8'))!;
    assert.deepEqual(save.tower, fixture('maps-complete').tower);
  });
});

describe('the new Tower in a backup code', () => {
  test('carries everything but the match and the try in progress', () => {
    const save = migrate(fixture('maps-complete'));
    startAscent(save, 'ab'.repeat(16));
    currentTry(save, 'cd'.repeat(16));
    save.ascent!.petals = 77;
    save.ascent!.bought = ['magpie', 'cat'];
    const back = importCode(exportCode(save))!;
    assert.equal(back.ascent!.climb!.attempt, null);
    assert.deepEqual(back.ascent, { ...save.ascent, climb: { ...save.ascent!.climb, attempt: null } });
    assert.ok(save.ascent!.climb!.attempt, 'the save itself keeps its try');
  });
});
