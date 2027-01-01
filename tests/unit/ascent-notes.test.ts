// The new Tower's play notes, the owner's report on them, and its pictures.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, test } from 'node:test';
// @ts-expect-error A plain script, with no types of its own.
import { report } from '../../scripts/playlog.mjs';
import { ascentRules, currentTry, endAscent, startAscent, tableOf } from '../../src/meta/ascent.ts';
import { DECOR_IDS, GUARDIANS, MEDALLION_IDS, PACKET_INFO, RULE_IDS } from '../../src/meta/ascent-data.ts';
import { climbNote, joinClimb, matchNote, noteHead, progressNote, startLog, trackRounds } from '../../src/meta/playlog.ts';
import { checkNote, type Note } from '../../src/meta/playnote.ts';
import { finishMatch, newTracker } from '../../src/meta/progress.ts';
import { defaultSave, type SavedMatch } from '../../src/meta/save.ts';
import { endClimb, startClimb } from '../../src/meta/tower.ts';
import { playMatch } from '../../src/sim/driver.ts';

const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const head = (n: number) => noteHead(uuid(n), uuid(1), 1_800_000_000_000 + n, 'abc123');
const valid = (n: Note) => assert.ok(checkNote(JSON.parse(JSON.stringify(n))), JSON.stringify(n));

/** Plays a Guardian floor with a bot in her seat. The Guardian is not the one the classic Tower has on Floor 10. */
function guardianFloor() {
  const save = defaultSave();
  const climb = startAscent(save, 'cd'.repeat(16));
  Object.assign(climb, { floor: 10, packets: ['twin', 'magpie'], medallions: ['raft', 'ribbon'] });
  Object.assign(climb.set, { rule: 'flower', guardian: 'hoot' });
  climb.set.tables[9] = ['hoot', 'mallow'];
  const attempt = currentTry(save, 'ab'.repeat(16));
  const { lineup } = tableOf(climb);
  const match = { lineup, mode: { kind: 'ascent', floor: 10 }, back: '', cloth: '', boss: false, ui: { order: [], sort: 'number', slots: [], roundShown: 0 }, tracker: newTracker(), botTurns: [] } as unknown as SavedMatch;
  let log: ReturnType<typeof startLog> | null = null;
  const out = playMatch(['hoot', ...lineup], attempt.seed, 'tower', ascentRules(climb), attempt.phases, (events, state) => {
    match.game = state;
    log ??= startLog(match, uuid(9), true);
    trackRounds(log, state, events);
  });
  assert.deepEqual(out.illegal, []);
  const climbLog = joinClimb(null, climb, uuid(7));
  const summary = finishMatch(save, match);
  return { save, summary, attempt, note: matchNote(head(2), log!, match, summary, false, save.settings, climbLog), climbLog };
}

describe('notes from the new Tower', () => {
  const { save, summary, attempt, note, climbLog } = guardianFloor();

  test('a floor carries its rule, its own Guardian, the cards, the medallions and the petals', () => {
    valid(note);
    assert.equal(note.mode, 'ascent');
    assert.equal(note.tower, undefined);
    const a = note.ascent!;
    assert.deepEqual([a.climb, a.floor, a.rule, a.guardian, a.packets, a.medallions, a.phases], [uuid(7), 10, 'flower', 'hoot', ['twin', 'magpie'], ['raft', 'ribbon'], attempt.phases]);
    assert.deepEqual([a.cleared, a.place, a.petals], [summary.ascent!.cleared, summary.ascent!.place, summary.ascent!.petals.total + summary.ascent!.planted]);
  });

  test('a climb and the progress so far name the new Tower apart from the classic one', () => {
    const before = progressNote(head(3), defaultSave());
    valid(before);
    assert.equal(before.ascent, undefined);
    const ended = climbNote(head(4), climbLog, endAscent(save), 'choice');
    valid(ended);
    assert.deepEqual(ended.ascent!.packets, ['twin', 'magpie']);
    const now = progressNote(head(5), save);
    valid(now);
    assert.equal(now.ascent!.climbs, 1);
    assert.equal(now.ascent!.history.length, 1);
  });

  test('a note with a fact the game never sends is refused', () => {
    const copy = JSON.parse(JSON.stringify(note));
    assert.ok(checkNote(copy));
    assert.equal(checkNote({ ...copy, ascent: { ...copy.ascent, comment: 'hello' } }), null);
    assert.equal(checkNote({ ...copy, ascent: { ...copy.ascent, rule: 'Anything typed' } }), null);
  });

  test('the report shows the two Towers apart', () => {
    const old = defaultSave();
    startClimb(old);
    const classic = climbNote(head(6), { id: uuid(8), floor: 1, attempt: 1, ms: 60_000, complete: true }, endClimb(old), 'choice');
    const fresh = climbNote(head(7), climbLog, { floor: 10, oldBest: 0, newBest: true, run: { floorsCleared: 9, phasesCompleted: 20, guardiansBeaten: 0, petals: 30 }, guardians: [], medallions: ['raft'], packets: ['twin'] }, 'hearts');
    const text: string = report([note, classic, fresh, progressNote(head(8), save)], {});
    for (const title of ['Tower, by floor', 'Tower, by rule', 'Tower, by Guardian', 'Tower, by opponents', 'Tower, by medallion carried', 'Where Secret Stair climbs end', 'Where Tower climbs end']) assert.ok(text.includes(`\n${title}\n`), title);
    assert.ok(!text.includes('\nSecret Stair, by floor\n'));
    assert.match(text, /Flower of the Round +1 /);
    assert.match(text, /Professor Hoot +1 /);
    assert.match(text, /Where Secret Stair climbs end\n.*\n.*\n +Floor 1 +1 /);
    assert.match(text, /Where Tower climbs end\n.*\n.*\n +Floor 10 +1 /);
  });
});

describe('the new Tower\'s pictures', () => {
  const DIR = 'public/ascent/art';
  const there = readdirSync(DIR).sort();

  test('every picture the game asks for is there, and no other', () => {
    const wanted = [
      ...Object.keys(GUARDIANS).map((g) => `scene-${g}`), ...RULE_IDS.map((r) => `rule-${r}`), ...MEDALLION_IDS.map((m) => `medal-${m}`),
      ...Object.keys(PACKET_INFO).map((p) => `packet-${p}`), ...DECOR_IDS.map((d) => `decor-${d}`), 'stall', 'wave', 'stair',
    ].map((n) => `${n}.webp`).sort();
    assert.deepEqual(there, wanted);
    for (const g of ['marigold', 'hoot', 'pip']) for (const mood of ['intense', 'sad']) assert.ok(existsSync(`assets/portraits/${g}-${mood}.png`), `${g} ${mood}`);
  });

  test('they stay small, and are fetched only from the game itself', () => {
    const sizes = there.map((f) => statSync(`${DIR}/${f}`).size);
    assert.ok(Math.max(...sizes) <= 170 * 1024, 'no picture over 170 KB');
    assert.ok(sizes.reduce((a, b) => a + b, 0) < 2 * 1024 * 1024, 'under 2 MB in all');
    assert.match(readFileSync('src/ui/ascent/parts.ts', 'utf8'), /`ascent\/art\/\$\{name\}\.webp`/);
  });
});
