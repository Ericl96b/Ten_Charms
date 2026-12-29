// A stand-in for the play notes' receiver, for tests and development builds. It runs the receiver's own code against a
// database in memory, so nothing ever leaves this PC. Usage: node scripts/playlog-standin.ts [port]
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import receiver, { type Env } from '../receiver/src/index.ts';

/** The receiver's settings and a fresh database, close enough to Cloudflare's for its code not to know the difference. */
export function standIn(origin: string, over: Partial<Env> = {}): { env: Env; db: DatabaseSync } {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../receiver/migrations/0001_notes.sql', import.meta.url), 'utf8'));
  type Bound = ReturnType<Env['DB']['prepare']>;
  const prepare = (sql: string, values: unknown[] = []): Bound => ({
    bind: (...v: unknown[]) => prepare(sql, v),
    run: async () => { db.prepare(sql).run(...values as (string | number)[]); },
  });
  const always = { limit: async () => ({ success: true }) };
  return {
    db,
    env: { DB: { prepare: (sql) => prepare(sql), batch: async (all) => { for (const s of all) await s.run(); } }, PER_SENDER: always, EVERYONE: always, ORIGIN: origin, OPEN: 'yes', KEEP_DAYS: '365', ...over },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.argv[2] ?? 4176);
  const { env, db } = standIn('http://localhost:4174');
  createServer((req, res) => {
    // For the tests only: what the database holds for one phone.
    const url = new URL(req.url ?? '/', `http://localhost:${port}`);
    if (url.pathname === '/stored') {
      const rows = db.prepare('SELECT body FROM notes WHERE player = ?').all(url.searchParams.get('player') ?? '');
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(`[${rows.map((r) => r.body).join(',')}]`);
      return;
    }
    const parts: Buffer[] = [];
    req.on('data', (d: Buffer) => parts.push(d)).on('end', () => {
      const body = Buffer.concat(parts);
      void receiver.fetch(new Request(url, { method: req.method, headers: req.headers as Record<string, string>, body: body.length > 0 ? body : undefined }), env).then(async (out) => {
        res.writeHead(out.status, Object.fromEntries(out.headers)).end(await out.text());
      });
    });
  }).listen(port, () => console.log(`Play notes stand-in at http://localhost:${port}/`));
}
