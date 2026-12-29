// The play notes' receiver: a Cloudflare Worker with a D1 database. It does two things, and only these: it stores notes
// that pass every check, and it deletes one phone's notes. It never gives any data out, and it logs nothing. The owner
// reads the database with Wrangler, through scripts/playlog.mjs.
import { MAX_BATCH, MAX_BODY, UUID, checkNote } from '../../src/meta/playnote.ts';

type Statement = { bind(...values: unknown[]): Statement; run(): Promise<unknown> };
export type Env = {
  DB: { prepare(sql: string): Statement; batch(all: Statement[]): Promise<unknown> };
  /** Requests from one sender, and from everyone together, so junk can't use up the day's free allowance. */
  PER_SENDER: { limit(o: { key: string }): Promise<{ success: boolean }> };
  EVERYONE: { limit(o: { key: string }): Promise<{ success: boolean }> };
  /** The only site whose pages may send here. It keeps other sites out, but anyone can fake it outside a browser. */
  ORIGIN: string;
  /** "no" turns new notes away. Phones keep theirs and try again later, and deleting still works. */
  OPEN: string;
  KEEP_DAYS: string;
};

const DAY = 24 * 60 * 60 * 1000;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = { 'Access-Control-Allow-Origin': env.ORIGIN, Vary: 'Origin' };
    const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    const path = new URL(request.url).pathname;
    if (path !== '/notes' && path !== '/forget') return reply(404);
    if (request.headers.get('Origin') !== env.ORIGIN) return reply(403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type' } });
    if (request.method !== 'POST') return reply(405);
    if (path === '/notes' && env.OPEN !== 'yes') return reply(503);
    try {
      // The address is only a key for counting, and only for a minute. It is never stored or logged.
      const sender = request.headers.get('CF-Connecting-IP') ?? 'unknown';
      if (!(await env.PER_SENDER.limit({ key: sender })).success || !(await env.EVERYONE.limit({ key: 'all' })).success) return reply(429);
      const raw = await readBody(request);
      if (raw === null) return reply(413);
      let body: Record<string, unknown>;
      try { body = Object(JSON.parse(raw)) as Record<string, unknown>; } catch { return reply(400); }
      return path === '/notes' ? await store(body.notes, env, reply) : await forget(body.player, env, reply);
    } catch {
      return reply(500);
    }
  },

  /** Once a day: notes past the agreed time go. */
  async scheduled(_event: unknown, env: Env): Promise<void> {
    const days = Number(env.KEEP_DAYS);
    if (!(days >= 1)) return;
    await env.DB.prepare('DELETE FROM notes WHERE received < ?').bind(Date.now() - days * DAY).run();
  },
};

/** The request's text, or null if it's too big. Stops reading at the limit, whatever length it claimed. */
async function readBody(request: Request): Promise<string | null> {
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BODY) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BODY) { await reader.cancel(); return null; }
    text += decoder.decode(value, { stream: true });
  }
}

type Reply = (status: number, body?: unknown) => Response;

/** Stores each good note once. Says which were taken, so the phone can let them go, and which never will be. */
async function store(notes: unknown, env: Env, reply: Reply): Promise<Response> {
  if (!Array.isArray(notes) || notes.length === 0 || notes.length > MAX_BATCH) return reply(400);
  const good = notes.map(checkNote).filter((n) => n !== null);
  const idOf = (n: unknown) => (typeof n === 'object' && n !== null ? (n as { id?: unknown }).id : null);
  const refused = notes.filter((n) => checkNote(n) === null).map(idOf).filter((id) => typeof id === 'string' && UUID.test(id));
  if (good.length > 0) {
    const now = Date.now();
    const insert = env.DB.prepare('INSERT OR IGNORE INTO notes (id, player, received, body) VALUES (?, ?, ?, ?)');
    await env.DB.batch(good.map((n) => insert.bind(n.id, n.player, now, JSON.stringify(n))));
  }
  return reply(200, { ok: good.map((n) => n.id), refused });
}

/** Only the phone's long random ID will do: the short player code is no use here. */
async function forget(player: unknown, env: Env, reply: Reply): Promise<Response> {
  if (typeof player !== 'string' || !UUID.test(player)) return reply(400);
  await env.DB.prepare('DELETE FROM notes WHERE player = ?').bind(player).run();
  return reply(200);
}
