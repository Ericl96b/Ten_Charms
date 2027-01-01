// The owner's side of the play notes. Everything it keeps is in private/playlog/, which git ignores.
// Usage: node scripts/playlog.mjs pull                      downloads new notes, and drops ones a player has deleted
//        node scripts/playlog.mjs report                    a readable summary, by group
//        node scripts/playlog.mjs name <CODE> main|owner|other   says whose notes a player code's are
// Anyone can send to the receiver's address, so notes are only ever data: each is checked again here before it's kept.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BOTS, COVE_STOPS, GLADE_STOPS, STOPS } from '../src/content.ts';
import { phaseText } from '../src/engine/phases.ts';
import { MEDALLIONS, RULE_SETS } from '../src/meta/ascent-data.ts';
import { CODE, UUID, checkNote } from '../src/meta/playnote.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(root, 'private', 'playlog');
const NOTES = join(DIR, 'notes.jsonl');
const NAMES = join(DIR, 'players.json');
const WRANGLER = join(root, 'receiver', 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const DATABASE = 'ten-charms-notes';
const AT_ONCE = 200;
const GROUPS = { main: 'Main player', other: 'Everyone else', owner: 'Owner and test plays' };

/* ---------- Downloading ---------- */

const SIGN_IN = 'Not signed in to Cloudflare, or the sign-in has run out. Sign in again with:\n\n  cd receiver\n  npx wrangler login --device --scopes account:read user:read workers:write workers_scripts:write d1:write\n\nThen run this again.';

/** Runs one query through Wrangler with the owner's own sign-in, and returns its rows. */
function query(sql) {
  if (!existsSync(WRANGLER)) throw new Error("Wrangler isn't installed yet. Run: npm ci --prefix receiver");
  const res = spawnSync(process.execPath, [WRANGLER, 'd1', 'execute', DATABASE, '--remote', '--yes', '--json', '--command', sql], {
    cwd: join(root, 'receiver'), encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' },
  });
  const said = `${res.stdout ?? ''}\n${res.stderr ?? ''}`;
  if (res.status !== 0) {
    if (/not authenticated|not logged in|wrangler login|CLOUDFLARE_API_TOKEN|Authentication error|code: 10000|invalid_grant/i.test(said)) throw new Error(SIGN_IN);
    throw new Error(`Couldn't read the database:\n${said.trim()}`);
  }
  const out = JSON.parse(res.stdout.slice(res.stdout.indexOf('[')));
  if (!Array.isArray(out) || !Array.isArray(out[0]?.results)) throw new Error('The database gave an answer this script cannot read.');
  return out[0].results;
}

export function readNotes(file = NOTES) {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => checkNote(JSON.parse(line))).filter((n) => n !== null);
}

/**
 * What the local file should hold: exactly what the database holds. A note gone from there was deleted by its player,
 * or is over a year old, so it goes here too. `fetchBodies` downloads the ones not here yet.
 */
export function merge(local, ids, fetchBodies) {
  const wanted = new Set(ids);
  const kept = local.filter((n) => wanted.has(n.id));
  const have = new Set(kept.map((n) => n.id));
  const missing = ids.filter((id) => !have.has(id));
  const added = [];
  let refused = 0;
  for (let i = 0; i < missing.length; i += AT_ONCE) {
    for (const body of fetchBodies(missing.slice(i, i + AT_ONCE))) {
      let note = null;
      try { note = checkNote(JSON.parse(body)); } catch { /* counted below */ }
      if (note) added.push(note); else refused++;
    }
  }
  return { notes: [...kept, ...added].sort((a, b) => a.at - b.at), added: added.length, removed: local.length - kept.length, refused };
}

function pull() {
  const local = readNotes();
  const ids = query('SELECT id FROM notes').map((r) => r.id).filter((id) => typeof id === 'string' && UUID.test(id));
  if (ids.length === 0 && local.length > 0) {
    throw new Error(`The database is empty, but ${local.length} notes are already here. They've been left alone. If every player really did delete theirs, delete ${NOTES} by hand.`);
  }
  const result = merge(local, ids, (some) => query(`SELECT body FROM notes WHERE id IN (${some.map((id) => `'${id}'`).join(',')})`).map((r) => r.body));
  mkdirSync(DIR, { recursive: true });
  // Written beside the old file first, so stopping partway can't lose what's here.
  writeFileSync(`${NOTES}.new`, result.notes.map((n) => JSON.stringify(n) + '\n').join(''));
  renameSync(`${NOTES}.new`, NOTES);
  console.log(`${result.added} new ${result.added === 1 ? 'note' : 'notes'}, ${result.notes.length} in all, in private/playlog/notes.jsonl.`);
  if (result.removed) console.log(`${result.removed} removed here too, because their player deleted them or they passed a year.`);
  if (result.refused) console.log(`${result.refused} skipped: not in a shape the game makes.`);
  const names = readNames();
  const unnamed = [...new Set(result.notes.filter((n) => !n.test && !names[n.code]).map((n) => n.code))].sort();
  if (unnamed.length) console.log(`Player codes with no name yet: ${unnamed.join(', ')}\nSay whose they are with: node scripts/playlog.mjs name <CODE> main|owner|other`);
}

/* ---------- Whose notes ---------- */

function readNames() {
  return existsSync(NAMES) ? JSON.parse(readFileSync(NAMES, 'utf8')) : {};
}

function name(code, group) {
  const id = String(code ?? '').toUpperCase();
  if (!CODE.test(id) || !Object.hasOwn(GROUPS, group ?? '')) throw new Error('Usage: node scripts/playlog.mjs name ROSE-4821 main|owner|other');
  mkdirSync(DIR, { recursive: true });
  writeFileSync(NAMES, JSON.stringify({ ...readNames(), [id]: group }, null, 2) + '\n');
  console.log(`${id}: ${GROUPS[group]}`);
}

/* ---------- The report ---------- */

const mean = (all) => (all.length ? all.reduce((a, b) => a + b, 0) / all.length : null);
const fixed = (x) => (x === null ? '–' : x.toFixed(1));
const won = (m) => m.result === 'won' || m.result === 'shared';
const botName = (id) => BOTS[id]?.name ?? id;
const PLACES = new Map([
  ...STOPS.map((s, i) => [`garden ${i + 1}`, `Rose Garden ${i + 1}, ${botName(s.featured)}`]),
  ...GLADE_STOPS.map((s) => [`glade ${s.id}`, `Moonlit Glade ${s.id}, ${botName(s.featured)}`]),
  ...COVE_STOPS.map((s) => [`cove ${s.id}`, `Mermaid Cove ${s.id}, ${botName(s.featured)}`]),
]);
const label = (phase) => { try { return phaseText(phase); } catch { return `Phase ${phase}`; } };

function groupBy(all, keyOf) {
  const out = new Map();
  for (const x of all) { const k = keyOf(x); out.set(k, [...(out.get(k) ?? []), x]); }
  return out;
}

function table(title, head, rows) {
  if (rows.length === 0) return '';
  const all = [head, ...rows.map((r) => r.map(String))];
  const wide = head.map((_, i) => Math.max(...all.map((r) => r[i].length)));
  const line = (r) => '  ' + r.map((c, i) => (i === 0 ? c.padEnd(wide[i]) : c.padStart(wide[i]))).join('  ');
  return [`\n${title}`, line(head), '  ' + wide.map((w) => '-'.repeat(w)).join('  '), ...rows.map((r) => line(r.map(String)))].join('\n');
}

const matchRow = (key, ms) => {
  const full = ms.filter((m) => m.complete && m.result !== 'forfeit');
  return [key, ms.length, `${Math.round((100 * ms.filter(won).length) / ms.length)}%`, ms.filter((m) => m.result === 'forfeit').length, fixed(mean(full.map((m) => m.rounds))), fixed(mean(full.map((m) => m.minutes)))];
};
const MATCH_HEAD = ['', 'Matches', 'Won', 'Forfeits', 'Rounds', 'Minutes'];
const clearRow = (key, ms) => matchRow(key, ms).with(2, `${Math.round((100 * ms.filter((m) => m.ascent.cleared).length) / ms.length)}%`);
const CLEAR_HEAD = MATCH_HEAD.with(2, 'Cleared');

/** One group's figures. The number of matches or rounds stands beside every one. */
export function summarize(notes) {
  const matches = notes.filter((n) => n.kind === 'match');
  const climbs = notes.filter((n) => n.kind === 'climb');
  const latest = new Map();
  for (const n of notes) if (n.kind === 'progress' && (latest.get(n.player)?.at ?? 0) <= n.at) latest.set(n.player, n);
  const maps = matches.filter((m) => m.stop !== null);
  const tower = matches.filter((m) => m.tower);
  const ascent = matches.filter((m) => m.ascent);
  const out = [`${matches.length} matches and ${climbs.length} climbs, from ${new Set(notes.map((n) => n.player)).size} player(s)`];

  for (const p of latest.values()) {
    const s = p.stats;
    out.push(`\nWhen ${p.code} began sharing (${new Date(p.at).toISOString().slice(0, 10)}): ${s.played} matches played, ${s.won} won; best Secret Stair floor ${p.tower.best}, ${p.tower.climbs} climbs${p.ascent ? `; best Tower floor ${p.ascent.best}, ${p.ascent.climbs} climbs, ${p.ascent.petals} petals` : ''}`);
    if (p.tower.history.length) out.push(`  Last ${p.tower.history.length} Secret Stair climbs ended on floors ${p.tower.history.map(([f]) => f).join(', ')} (newest first)`);
    if (p.ascent?.history.length) out.push(`  Last ${p.ascent.history.length} Tower climbs ended on floors ${p.ascent.history.map(([f]) => f).join(', ')} (newest first)`);
  }
  out.push(table('By stop', MATCH_HEAD, [...PLACES].map(([k, title]) => [title, maps.filter((m) => `${m.mode} ${m.stop}` === k)]).filter(([, ms]) => ms.length).map(([t, ms]) => matchRow(t, ms))));
  out.push(table('Free Play, by variant', MATCH_HEAD, [...groupBy(matches.filter((m) => m.mode === 'free'), (m) => m.variant)].map(([k, ms]) => matchRow(k, ms))));
  out.push(table('Secret Stair, by floor', MATCH_HEAD, [...groupBy(tower, (m) => m.tower.floor)].sort((a, b) => a[0] - b[0]).map(([k, ms]) => matchRow(`Floor ${k}`, ms))));
  out.push(table('Secret Stair, by Guardian', MATCH_HEAD, [...groupBy(tower.filter((m) => m.tower.guardian), (m) => m.tower.guardian)].map(([k, ms]) => matchRow(botName(k), ms))));
  // Second place can clear a floor of the new Tower, so these count floors cleared, not matches won.
  const floors = (title, groups) => out.push(table(title, CLEAR_HEAD, groups.map(([k, ms]) => clearRow(k, ms))));
  floors('Tower, by floor', [...groupBy(ascent, (m) => m.ascent.floor)].sort((a, b) => a[0] - b[0]).map(([k, ms]) => [`Floor ${k}`, ms]));
  floors('Tower, by rule', [...groupBy(ascent, (m) => RULE_SETS[m.ascent.rule]?.name ?? m.ascent.rule)]);
  floors('Tower, by Guardian', [...groupBy(ascent.filter((m) => m.ascent.guardian), (m) => botName(m.ascent.guardian))]);
  floors('Tower, by opponents', [...groupBy(ascent, (m) => m.opponents.length)].sort((a, b) => a[0] - b[0]).map(([k, ms]) => [`Against ${k}`, ms]));
  floors('Tower, by medallion carried', [...groupBy(ascent.flatMap((m) => m.ascent.medallions.map((id) => ({ id, m }))), (x) => x.id)].map(([k, xs]) => [MEDALLIONS[k]?.name ?? k, xs.map((x) => x.m)]));
  for (const [title, ended] of [['Where Secret Stair climbs end', climbs.filter((c) => !c.ascent)], ['Where Tower climbs end', climbs.filter((c) => c.ascent)]]) out.push(table(title, ['', 'Climbs', 'Hearts ran out', 'Ended by choice', 'Minutes'], [...groupBy(ended, (c) => c.floor)].sort((a, b) => a[0] - b[0]).map(([k, cs]) => [
    `Floor ${k}`, cs.length, cs.filter((c) => c.ended === 'hearts').length, cs.filter((c) => c.ended === 'choice').length, fixed(mean(cs.filter((c) => c.complete).map((c) => c.minutes))),
  ])));

  const rounds = matches.flatMap((m) => m.each);
  if (rounds.length) out.push(`\nTurns per round: ${fixed(mean(rounds.map((r) => r.turns)))} (${rounds.length} rounds, ${matches.length} matches)`);
  // Each match's rounds spent on a phase, whether or not she got past it.
  const spent = new Map();
  for (const m of matches) {
    for (const [phase, rs] of groupBy(m.each.filter((r) => r.phase[0] !== null), (r) => r.phase[0])) {
      const s = spent.get(phase) ?? { matches: 0, rounds: 0, done: 0, laid: [] };
      s.matches++;
      s.rounds += rs.length;
      s.done += rs.filter((r) => r.done[0] === 1).length;
      s.laid.push(...rs.filter((r) => r.laid !== null).map((r) => r.laid));
      spent.set(phase, s);
    }
  }
  out.push(table('Phases, longest first', ['', 'Matches', 'Rounds', 'Rounds each', 'Completed', 'Laid down on turn'], [...spent]
    .sort((a, b) => b[1].rounds / b[1].matches - a[1].rounds / a[1].matches)
    .map(([p, s]) => [label(p), s.matches, s.rounds, fixed(s.rounds / s.matches), `${Math.round((100 * s.done) / s.rounds)}%`, fixed(mean(s.laid))])));
  const partial = matches.filter((m) => !m.complete).length;
  if (partial) out.push(`\n${partial} of these matches joined partway, so their rounds and minutes are left out of the averages by stop and floor.`);
  return out.filter(Boolean).join('\n');
}

export function report(notes, names) {
  const groupOf = (n) => (n.test ? 'owner' : names[n.code] ?? 'other');
  const parts = Object.entries(GROUPS).map(([g, title]) => {
    const some = notes.filter((n) => groupOf(n) === g);
    return some.length ? `=== ${title} ===\n${summarize(some)}` : '';
  }).filter(Boolean);
  return parts.length ? `${parts.join('\n\n')}\n\nFigures from only a few matches say very little.` : 'No notes yet. Run: node scripts/playlog.mjs pull';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, ...rest] = process.argv.slice(2);
  try {
    if (mode === 'pull') pull();
    else if (mode === 'report') console.log(report(readNotes(), readNames()));
    else if (mode === 'name') name(...rest);
    else throw new Error('Usage: node scripts/playlog.mjs pull | report | name <CODE> main|owner|other');
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
