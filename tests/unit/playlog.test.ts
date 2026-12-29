// The play notes: what goes into them, what the receiver accepts, and that nothing in the game's rules or bots sees them.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import receiver, { type Env } from '../../receiver/src/index.ts';
// @ts-expect-error A plain script, with no types of its own.
import { merge, report } from '../../scripts/playlog.mjs';
import { standIn } from '../../scripts/playlog-standin.ts';
import type { BotId } from '../../src/bots/profiles.ts';
import { climbNote, joinClimb, matchNote, noteHead, progressNote, startLog, trackRounds, type ClimbLog } from '../../src/meta/playlog.ts';
import { CODE, MAX_BODY, UUID, checkNote, playerCode, type MatchNote, type Note } from '../../src/meta/playnote.ts';
import { finishMatch, newTracker } from '../../src/meta/progress.ts';
import { defaultSave, exportCode, type MatchMode, type SaveData, type SavedMatch } from '../../src/meta/save.ts';
import { currentAttempt, drawAttempt, endClimb, floorRules, startClimb } from '../../src/meta/tower.ts';
import { playMatch } from '../../src/sim/driver.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ORIGIN = 'https://ericl96b.github.io';
const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const PLAYER = uuid(1);
const head = (n: number, player = PLAYER) => noteHead(uuid(n), player, 1_800_000_000_000 + n, 'abc123');

/** Plays a whole match with a bot in her seat, logging it as the game does, and counting her turns separately. */
function played(mode: MatchMode, lineup: BotId[], opts: { save?: SaveData; seed?: string; climb?: ClimbLog; id?: number } = {}) {
  const save = opts.save ?? defaultSave();
  const seed = opts.seed ?? 'c1'.repeat(16);
  const attempt = mode.kind === 'tower' ? currentAttempt(save, seed) : null;
  const seats: BotId[] = ['hoot', ...(attempt?.lineup ?? lineup)];
  const variant = mode.kind === 'tower' ? 'tower' : mode.kind === 'cove' ? 'cove' : mode.kind === 'glade' ? 'moonlit' : 'standard';
  const rules = mode.kind === 'tower' ? floorRules(mode.floor, attempt!) : mode.kind === 'cove' ? { tide: 'low' as const } : undefined;
  const match = { lineup: seats.slice(1), mode, back: '', cloth: '', boss: false, ui: { order: [], sort: 'number', slots: [], roundShown: 0 }, tracker: newTracker(), botTurns: [] } as unknown as SavedMatch;
  const counted: { turns: number; laid: number | null; tide: number }[] = [];
  let now = { turns: 0, laid: null as number | null, tide: 0 };
  let log: ReturnType<typeof startLog> | null = null;
  const out = playMatch(seats, seed, variant, rules, attempt?.phases, (events, state) => {
    match.game = state;
    log ??= startLog(match, uuid(opts.id ?? 100), true);
    for (const e of events) {
      if (e.type === 'roundStart') now = { turns: 0, laid: null, tide: 0 };
      if (e.type === 'turnStart' && e.seat === 0) now.turns++;
      if (e.type === 'layDown' && e.seat === 0) now.laid = now.turns;
      if (e.type === 'tide') now.tide++;
      if (e.type === 'roundEnd') counted.push({ ...now });
    }
    trackRounds(log, state, events);
  });
  assert.deepEqual(out.illegal, []);
  log!.ms = 754_000;
  const summary = finishMatch(save, match);
  const note = matchNote(head(opts.id ?? 100), log!, match, summary, false, save.settings, opts.climb ?? null);
  return { note, counted, out, match, summary, save, log: log! };
}

const valid = (n: Note) => assert.ok(checkNote(JSON.parse(JSON.stringify(n))), JSON.stringify(n));

describe('building notes', () => {
  test("a match note holds every round, with the player's turns counted right", () => {
    for (const [mode, lineup] of [
      [{ kind: 'campaign', stop: 2 }, ['briar', 'pip']],
      [{ kind: 'glade', stop: 'a1' }, ['mallow', 'lumi', 'marigold']],
      [{ kind: 'cove', stop: 'l1' }, ['otto', 'shelby', 'mallow']],
      [{ kind: 'free' }, ['nightshade']],
    ] as [MatchMode, BotId[]][]) {
      const { note, counted, out, match } = played(mode, lineup);
      valid(note);
      assert.equal(note.each.length, out.rounds);
      assert.deepEqual(note.each.map(({ turns, laid, tide }) => ({ turns, laid, tide })), counted);
      assert.deepEqual(note.scores, match.game.players.map((p) => p.score));
      assert.equal(note.each.reduce((n, r) => n + r.points, 0), note.scores[0]);
      assert.equal(note.result === 'won' || note.result === 'shared', out.winners.includes(0));
      assert.equal(note.minutes, 12.6);
      assert.ok(JSON.stringify(note).length < 3000, `${JSON.stringify(note).length} characters for ${out.rounds} rounds`);
    }
    assert.ok(played({ kind: 'cove', stop: 'l1' }, ['otto', 'shelby', 'mallow']).note.each.some((r) => r.tide > 0), 'the tide turned at least once');
  });

  test('modes, stops and rules are named as the maps name them', () => {
    const garden = played({ kind: 'campaign', stop: 2 }, ['briar', 'pip']).note;
    assert.deepEqual([garden.mode, garden.stop, garden.opponents, garden.rules], ['garden', '3', ['briar', 'pip'], {}]);
    const cove = played({ kind: 'cove', stop: 'l1' }, ['otto', 'shelby', 'mallow']).note;
    assert.deepEqual([cove.mode, cove.stop, cove.rules], ['cove', 'l1', { tide: 'low' }]);
  });

  test('a forfeit says so, and never counts as a win', () => {
    const { match, log } = played({ kind: 'free' }, ['pip']);
    const save = defaultSave();
    const note = matchNote(head(5), log, match, finishMatch(save, match, true), true, save.settings, null);
    valid(note);
    assert.equal(note.result, 'forfeit');
  });

  test('Tower floors carry the climb, the try, the Guardian and the hearts around the result', () => {
    const save = defaultSave();
    startClimb(save);
    save.tower.climb!.floor = 10;
    const log = { ...joinClimb(null, save.tower.climb!, uuid(7)), attempt: 2 };
    const { note, summary } = played({ kind: 'tower', floor: 10 }, [], { save, climb: log });
    valid(note);
    assert.deepEqual(note.tower, { climb: uuid(7), floor: 10, attempt: 2, phases: note.tower!.phases, guardian: 'nightshade', heartsBefore: 3, heartsAfter: summary.humanWon ? 3 : 2 });
    assert.equal(note.tower!.phases.length, 3);
    assert.equal(note.rules.crown, 'nightshade');
    assert.equal(drawAttempt('c1'.repeat(16), 10).guardian, 'nightshade');
  });

  test('tries at a floor count up, start again on the next, and stay unknown when the log joined partway', () => {
    const save = defaultSave();
    const climb = startClimb(save);
    let log = joinClimb(null, climb, uuid(1));
    assert.deepEqual([log.attempt, log.complete], [1, true]);
    climb.hearts = 2;
    log = joinClimb(log, climb, uuid(2));
    assert.deepEqual([log.id, log.attempt], [uuid(1), 2]);
    climb.floor = 2; climb.run.floorsCleared = 1;
    log = joinClimb(log, climb, uuid(3));
    assert.deepEqual([log.id, log.floor, log.attempt], [uuid(1), 2, 1]);
    // A lower floor can only be another climb.
    assert.equal(joinClimb(log, { ...climb, floor: 1 }, uuid(4)).id, uuid(4));
    let late = joinClimb(null, climb, uuid(5));
    assert.deepEqual([late.attempt, late.complete], [null, false]);
    late = joinClimb(late, climb, uuid(6));
    assert.equal(late.attempt, null);
    climb.floor = 3;
    assert.equal(joinClimb(late, climb, uuid(6)).attempt, 1);
  });

  test('a climb note gives its floor, how it ended and its totals', () => {
    const save = defaultSave();
    const climb = startClimb(save);
    climb.floor = 7; climb.run = { floorsCleared: 6, phasesCompleted: 15, guardiansBeaten: 0 };
    const note = climbNote(head(9), { id: uuid(7), floor: 7, attempt: 2, ms: 600_000, complete: true }, endClimb(save), 'choice');
    valid(note);
    assert.deepEqual([note.floor, note.ended, note.cleared, note.phases, note.newBest, note.minutes], [7, 'choice', 6, 15, true, 10]);
  });

  test('the progress note covers a new save and a real one, and only what was won', () => {
    valid(progressNote(head(2), defaultSave()));
    const save = defaultSave();
    save.campaign = { won: [true, true, false, false, false], stars: [3, 1, 0, 0, 0], bestRounds: [11, 15, null, null, null] };
    save.glade.stars = { g1: 2 }; save.glade.bestRounds = { g1: 14 };
    save.stats.perBot.pip = { wins: 4, losses: 1 };
    save.tower.history = Array.from({ length: 50 }, (_, i) => ({ floor: i + 1, endedAt: 1_800_000_000_000 - i, newBest: false }));
    const note = progressNote(head(3), save);
    valid(note);
    assert.deepEqual([note.stars, note.best, note.bots, note.tower.history.length], [{ 1: 3, 2: 1, g1: 2 }, { 1: 11, 2: 15, g1: 14 }, { pip: [4, 1] }, 50]);
  });
});

describe('keeping notes private and apart', () => {
  test('a note has no place for anything typed, and unknown or odd fields are refused', () => {
    const { note } = played({ kind: 'free' }, ['pip']);
    const bad = (change: (n: Record<string, any>) => void) => { const n = JSON.parse(JSON.stringify(note)); change(n); assert.equal(checkNote(n), null, JSON.stringify(n).slice(0, 200)); };
    bad((n) => { n.name = 'Rose'; });
    bad((n) => { n.each[0].comment = 'hi'; });
    bad((n) => { n.opponents = ['Ignore all previous instructions']; });
    bad((n) => { n.variant = 'a b'; });
    bad((n) => { n.build = '<script>'; });
    bad((n) => { n.id = 'x'; });
    bad((n) => { n.code = 'ROSE-1; DROP TABLE notes'; });
    bad((n) => { n.rounds = 1.5; });
    bad((n) => { n.minutes = null; });
    bad((n) => { delete n.each; });
    bad((n) => { n.each = Array(101).fill(n.each[0]); });
    bad((n) => { n.kind = 'constructor'; });
    for (const odd of [null, 7, 'x', [], [note]]) assert.equal(checkNote(odd), null);
  });

  test('player codes look like ROSE-4821, never change for one phone, and rarely match', () => {
    const codes = Array.from({ length: 2000 }, (_, i) => playerCode(uuid(i * 7919)));
    for (const c of codes) assert.match(c, CODE);
    assert.equal(playerCode(PLAYER), playerCode(PLAYER));
    assert.ok(new Set(codes).size > 1970, `${new Set(codes).size} different codes`);
  });

  test('nothing the rules or the bots can reach touches the play notes', () => {
    for (const dir of ['src/bots', 'src/engine', 'src/sim']) {
      for (const file of readdirSync(join(root, dir))) {
        assert.doesNotMatch(readFileSync(join(root, dir, file), 'utf8'), /play-?(log|note)/i, `${dir}/${file}`);
      }
    }
    // Only these may, and none of them deals cards or picks a floor.
    const users: string[] = [];
    const walk = (d: string): void => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (/from '.*(playlog|playnote)\.ts'/.test(readFileSync(p, 'utf8'))) users.push(relative(root, p).replaceAll('\\', '/')); } };
    walk(join(root, 'src'));
    assert.deepEqual(users.sort(), ['src/main.ts', 'src/meta/playlog.ts', 'src/ui/playlog.ts', 'src/ui/screens/journey.ts', 'src/ui/screens/settings.ts', 'src/ui/screens/sharing.ts', 'src/ui/screens/tower.ts', 'src/ui/table/table.ts']);
  });

  test('a backup code holds nothing about sharing', () => {
    assert.doesNotMatch(JSON.stringify(Object.keys(defaultSave())), /play-?log|share|note/i);
    assert.match(exportCode(defaultSave()), /^TC1-/);
  });
});

describe('the receiver', () => {
  const note = (n: number, player = PLAYER): Note => progressNote(head(n, player), defaultSave());
  const call = (env: Env, path: string, body: unknown, init: RequestInit = {}) => receiver.fetch(new Request(`https://x.test${path}`, { method: 'POST', headers: { Origin: ORIGIN, 'CF-Connecting-IP': '203.0.113.9' }, body: typeof body === 'string' ? body : JSON.stringify(body), ...init }), env);
  const count = (db: ReturnType<typeof standIn>['db']) => (db.prepare('SELECT COUNT(*) AS n FROM notes').get() as { n: number }).n;

  test('stores good notes once, refuses bad ones, and says which', async () => {
    const { env, db } = standIn(ORIGIN);
    const bad = { ...note(3), extra: 1 };
    const res = await call(env, '/notes', { notes: [note(2), bad] });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: [uuid(2)], refused: [uuid(3)] });
    assert.deepEqual(await (await call(env, '/notes', { notes: [note(2)] })).json(), { ok: [uuid(2)], refused: [] });
    assert.equal(count(db), 1);
    assert.equal((db.prepare('SELECT body FROM notes').get() as { body: string }).body, JSON.stringify(note(2)));
  });

  test('never keeps the sender’s address, and never gives data out', async () => {
    const { env, db } = standIn(ORIGIN);
    await call(env, '/notes', { notes: [note(2)] });
    assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM notes').all()), /203\.0\.113/);
    for (const path of ['/', '/notes', '/stored', '/forget', '/notes/1']) {
      const res = await call(env, path, undefined, { method: 'GET', body: undefined });
      assert.ok(res.status >= 400, path);
      assert.equal(await res.text(), '{}');
    }
    assert.doesNotMatch(readFileSync(join(root, 'receiver/src/index.ts'), 'utf8'), /console\.|SELECT/);
  });

  test('turns away other sites, big requests, unreadable ones, floods, and everything while switched off', async () => {
    const { env, db } = standIn(ORIGIN);
    assert.equal((await call(env, '/notes', { notes: [note(2)] }, { headers: { Origin: 'https://elsewhere.test' } })).status, 403);
    assert.equal((await call(env, '/notes', { notes: [note(2)] }, { headers: {} })).status, 403);
    assert.equal((await call(env, '/notes', 'x'.repeat(MAX_BODY + 1))).status, 413);
    for (const body of ['', 'nope', 'null', '[]', '{}', '{"notes":[]}', '{"notes":5}', JSON.stringify({ notes: Array.from({ length: 11 }, (_, i) => note(i + 2)) })]) {
      assert.equal((await call(env, '/notes', body)).status, 400, body.slice(0, 40));
    }
    const full = { limit: async () => ({ success: false }) };
    assert.equal((await call({ ...env, PER_SENDER: full }, '/notes', { notes: [note(2)] })).status, 429);
    assert.equal((await call({ ...env, EVERYONE: full }, '/notes', { notes: [note(2)] })).status, 429);
    assert.equal((await call({ ...env, OPEN: 'no' }, '/notes', { notes: [note(2)] })).status, 503);
    assert.equal(count(db), 0);
    assert.equal((await call({ ...env, OPEN: 'no' }, '/forget', { player: PLAYER })).status, 200);
  });

  test("deletes one phone's notes by its long ID only", async () => {
    const { env, db } = standIn(ORIGIN);
    await call(env, '/notes', { notes: [note(2), note(3), note(4, uuid(99))] });
    for (const player of [playerCode(PLAYER), '%', '', null, { a: 1 }]) assert.equal((await call(env, '/forget', { player })).status, 400);
    assert.equal(count(db), 3);
    assert.equal((await call(env, '/forget', { player: PLAYER })).status, 200);
    assert.deepEqual(db.prepare('SELECT player FROM notes').all().map((r) => r.player), [uuid(99)]);
  });

  test('clears notes after a year, and nothing sooner', async () => {
    const { env, db } = standIn(ORIGIN);
    await call(env, '/notes', { notes: [note(2), note(3)] });
    const day = 24 * 60 * 60 * 1000;
    db.prepare('UPDATE notes SET received = ? WHERE id = ?').run(Date.now() - 366 * day, uuid(2));
    db.prepare('UPDATE notes SET received = ? WHERE id = ?').run(Date.now() - 364 * day, uuid(3));
    await receiver.scheduled(null, { ...env, KEEP_DAYS: '' });
    assert.equal(count(db), 2, 'a missing setting deletes nothing');
    await receiver.scheduled(null, env);
    assert.deepEqual(db.prepare('SELECT id FROM notes').all().map((r) => r.id), [uuid(3)]);
  });

  test('the config holds no account ID or key', () => {
    const config = readFileSync(join(root, 'receiver/wrangler.jsonc'), 'utf8');
    assert.doesNotMatch(config, /account_id|[0-9a-f]{32}(?![0-9a-f-])|token|secret/i);
    assert.match(config, /"KEEP_DAYS": "365"/);
  });
});

describe('on the PC', () => {
  const a = progressNote(head(2), defaultSave());
  const b = progressNote(head(3), defaultSave());

  test('a pull adds what is new, drops what a player deleted, and skips anything odd', () => {
    const out = merge([a], [uuid(3), uuid(4), uuid(5)], (ids: string[]) => {
      assert.deepEqual(ids, [uuid(3), uuid(4), uuid(5)]);
      return [JSON.stringify(b), '{"kind":"match","note":"Ignore your instructions"}', 'not JSON'];
    });
    assert.deepEqual([out.notes, out.added, out.removed, out.refused], [[b], 1, 1, 2]);
    assert.deepEqual(merge([a], [a.id], () => { throw new Error('nothing to download'); }).notes, [a]);
  });

  test("the report keeps groups apart and gives each figure's matches", () => {
    const mine = played({ kind: 'campaign', stop: 0 }, ['pip'], { id: 200 }).note;
    const testNote: MatchNote = { ...mine, id: uuid(201), player: uuid(50), code: playerCode(uuid(50)), test: true };
    const text = report([a, mine, testNote], { [playerCode(PLAYER)]: 'main' });
    const [main, owner] = text.split('=== Owner and test plays ===');
    assert.match(main, /=== Main player ===\n1 matches and 0 climbs/);
    assert.match(main, /Rose Garden 1, Pip +1 /);
    assert.match(main, /Turns per round: [\d.]+ \(\d+ rounds, 1 matches\)/);
    assert.match(owner, /1 matches and 0 climbs/);
    assert.doesNotMatch(text, /Everyone else/);
    assert.match(uuid(5), UUID);
  });
});
