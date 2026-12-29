// Play notes: asking first, sending, stopping, deleting, and never getting in the game's way. Everything here goes to
// the stand-in on this PC (scripts/playlog-standin.ts), which runs the receiver's own code.
import { mkdirSync } from 'node:fs';
import { expect, test as base, type Page } from '@playwright/test';
import { openApp, startMatch, tap } from './helpers.ts';
import { beginFloor, forceFloor, openIntro, towerAt, towerSave } from './tower-helpers.ts';

const RECEIVER = 'http://localhost:4176';
type Row = Record<string, any>;

/** The browsers' own reports of a request that failed because these tests cut the connection. */
const OFFLINE = /^Failed to load resource: (net::ERR_INTERNET_DISCONNECTED|WebKit encountered an internal error)$/;

/** As in helpers.ts, any error fails the test, except a request that these tests made fail. */
const test = base.extend<{ errors: string[]; sent: string[] }>({
  errors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error' && !`${m.text()} ${m.location().url}`.includes(RECEIVER) && !OFFLINE.test(m.text())) errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await use(errors);
    expect(errors, 'no console errors').toEqual([]);
  }, { auto: true }],
  /** Every request to any site but the game's own. */
  sent: [async ({ page }, use) => {
    const sent: string[] = [];
    page.on('request', (r) => { if (!/^(data|blob):|^http:\/\/localhost:417[45]\//.test(r.url())) sent.push(r.url()); });
    await use(sent);
  }, { auto: true }],
});

// The other tests start from "No thanks". These start from never having been asked.
test.use({ storageState: { cookies: [], origins: [] } });

const ask = (page: Page) => page.locator('[data-testid="share-ask"]');
const log = (page: Page): Promise<Row> => page.evaluate(() => JSON.parse(localStorage.getItem('ten-charms.playlog') ?? '{}'));
const waiting = (page: Page): Promise<Row[]> => page.evaluate(() => JSON.parse(localStorage.getItem('ten-charms.playlog.outbox') ?? '[]'));
const stored = async (player: string): Promise<Row[]> => (await fetch(`${RECEIVER}/stored?player=${player}`)).json() as Promise<Row[]>;
const kinds = async (player: string) => (await stored(player)).map((n) => n.kind).sort();
const PLAYED = { stats: { played: 3, won: 1 }, tutorial: { done: true, seen: [] } };

/** Opens the game as someone who has played before, and says yes. */
async function sayYes(page: Page, extra: Row = {}): Promise<string> {
  await openApp(page, { ...PLAYED, ...extra });
  await tap(page, '[data-testid="share-yes"]');
  await ask(page).waitFor({ state: 'detached' });
  const { player } = await log(page);
  await expect.poll(() => kinds(player)).toEqual(['progress']);
  await page.evaluate(() => (window as any).__TC__.setTestScale(0.05));
  return player;
}

/** Ends the match at the table now, through the game's own ending. */
async function finish(page: Page, won = true): Promise<void> {
  await page.waitForFunction(() => (window as any).__TC__.idle(), null, { timeout: 30_000 });
  await page.evaluate((w) => (window as any).__TC__.forceFloor(w), won);
  // New Charms and cups each wait for a tap first.
  await page.waitForFunction(() => {
    document.querySelector<HTMLElement>('[data-testid="reveal"], [data-testid="reveal-charm"]')?.click();
    return document.querySelector('[data-testid="continue"], [data-testid="back-map"]') !== null;
  }, null, { timeout: 30_000, polling: 100 });
}

async function toMap(page: Page): Promise<void> {
  await page.evaluate(() => document.querySelector<HTMLElement>('[data-testid="continue"], [data-testid="back-map"]')!.click());
  await page.waitForSelector('[data-screen="journey"]');
}

async function openSettings(page: Page): Promise<void> {
  await tap(page, '[data-testid="settings"]');
  await page.waitForSelector('[data-testid="settings-screen"]');
}

test('play notes: a new player is asked only after a first match, and No thanks is final', async ({ page, sent }) => {
  await openApp(page, { tutorial: { done: true, seen: [] } });
  await page.waitForTimeout(1800);
  await expect(ask(page)).toHaveCount(0);
  await page.evaluate(() => (window as any).__TC__.setTestScale(0.05));
  await startMatch(page, { lineup: ['pip'] });
  await finish(page, false);
  await page.waitForTimeout(1200);
  await expect(ask(page), 'never over the end of a match').toHaveCount(0);
  await toMap(page);
  await expect(ask(page)).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('Help the garden grow?');
  await tap(page, '[data-testid="share-no"]');
  await ask(page).waitFor({ state: 'detached' });
  await startMatch(page, { lineup: ['pip'] });
  await finish(page);
  await toMap(page);
  await page.reload();
  await page.waitForSelector('[data-testid="splash"]', { state: 'detached', timeout: 15_000 });
  await page.waitForTimeout(1800);
  await expect(ask(page)).toHaveCount(0);
  expect(await log(page)).toMatchObject({ answer: 'no', player: null, match: null, last: null });
  expect(await waiting(page)).toEqual([]);
  expect(sent).toEqual([]);
});

test('play notes: closing the window means no', async ({ page, sent }) => {
  await openApp(page, PLAYED);
  await expect(ask(page)).toBeVisible();
  await page.waitForTimeout(500);
  await page.touchscreen.tap(40, 60);
  await ask(page).waitFor({ state: 'detached' });
  expect((await log(page)).answer).toBe('no');
  expect(sent).toEqual([]);
});

test('play notes: the question waits for a story scene to finish', async ({ page }) => {
  await openApp(page, { ...PLAYED, campaign: { won: [true, true, true, true, true], stars: [1, 1, 1, 1, 1], bestRounds: [15, 15, 15, 15, 15] }, glade: { revealSeen: false }, backupPrompted: true });
  await page.waitForSelector('[data-testid="reveal-veil"]');
  let during = 0;
  while (await page.locator('.reveal-veil, .scene-skip').count() > 0) {
    if (await page.locator('.reveal-veil, .scene-skip').count() > 0) during += await ask(page).count();
    await page.waitForTimeout(60);
  }
  expect(during).toBe(0);
  await expect(page.locator('[data-map="glade"]')).toBeVisible();
  await expect(ask(page)).toBeVisible();
});

test('play notes: yes sends progress, then a whole match once, even across a reload', async ({ page }) => {
  const player = await sayYes(page);
  await startMatch(page, { lineup: ['pip'], mode: { kind: 'campaign', stop: 0 } });
  await page.evaluate(() => (window as any).__TC__.autoplay(true));
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('ten-charms.playlog')!).match?.each.length ?? 0) >= 2, null, { timeout: 90_000 });
  await page.reload();
  await page.waitForSelector('[data-screen="table"]');
  await page.waitForSelector('[data-testid="splash"]', { state: 'detached', timeout: 15_000 });
  await page.evaluate(() => { (window as any).__TC__.setTestScale(0.05); (window as any).__TC__.autoplay(true); });
  await page.waitForSelector('[data-testid="continue"], [data-testid="back-map"], [data-testid="reveal"], [data-testid="reveal-charm"]', { timeout: 120_000 });
  await expect.poll(() => kinds(player)).toEqual(['match', 'progress']);
  const note = (await stored(player)).find((n) => n.kind === 'match')!;
  expect(note).toMatchObject({ mode: 'garden', stop: '1', variant: 'standard', opponents: ['pip'], complete: true });
  expect(note.each.map((r: Row) => r.round)).toEqual(Array.from({ length: note.rounds }, (_, i) => i + 1));
  expect(note.each.every((r: Row) => r.turns > 0)).toBe(true);
  expect(note.minutes).toBeGreaterThan(0);
  expect(await waiting(page)).toEqual([]);
  // The end was saved, so opening the game again adds nothing.
  await page.reload();
  await page.waitForSelector('[data-testid="splash"]', { state: 'detached', timeout: 15_000 });
  await page.waitForTimeout(500);
  expect(await kinds(player)).toEqual(['match', 'progress']);
  // What Settings shows is what was sent.
  await openSettings(page);
  await tap(page, '[data-testid="share-see"]');
  expect(JSON.parse(await page.locator('[data-testid="last-note"]').inputValue())).toEqual(note);
  await expect(page.locator('[data-testid="player-code"]')).toHaveText(note.code);
  expect(note.code).toMatch(/^[A-Z]{4}-\d{4}$/);
});

test('play notes: turning it off mid-match stops at once, and a match joined partway says so', async ({ page }) => {
  const player = await sayYes(page);
  await startMatch(page, { lineup: ['pip'] });
  expect((await log(page)).match).not.toBeNull();
  await tap(page, '[data-testid="menu"]');
  await page.getByRole('button', { name: 'Settings' }).click();
  await tap(page, '[data-testid="share-notes"] [data-value="false"]');
  expect(await log(page)).toMatchObject({ answer: 'no', match: null, climb: null });
  await tap(page, '[data-testid="settings-back"]');
  await page.waitForSelector('[data-testid="settings-screen"]', { state: 'detached' });
  await finish(page);
  await toMap(page);
  await page.waitForTimeout(400);
  expect(await kinds(player)).toEqual(['progress']);
  // On again asks again, and the phone keeps its code. The match already under way is marked incomplete.
  await startMatch(page, { lineup: ['pip'] });
  await tap(page, '[data-testid="menu"]');
  await page.getByRole('button', { name: 'Settings' }).click();
  await tap(page, '[data-testid="share-notes"] [data-value="true"]');
  await tap(page, '[data-testid="share-yes"]');
  await ask(page).waitFor({ state: 'detached' });
  await expect(page.locator('[data-testid="share-notes"] [data-value="true"]')).toHaveClass(/on/);
  await tap(page, '[data-testid="settings-back"]');
  await page.waitForSelector('[data-testid="settings-screen"]', { state: 'detached' });
  await finish(page);
  await expect.poll(() => kinds(player)).toEqual(['match', 'progress', 'progress']);
  expect((await stored(player)).find((n) => n.kind === 'match')!.complete).toBe(false);
});

test('play notes: time on the map with a match left for later is not counted as playing', async ({ page }) => {
  await sayYes(page);
  await startMatch(page, { lineup: ['pip'] });
  // Leaves the app and comes back, as the phone would report it.
  const hide = (hidden: boolean) => page.evaluate((v) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => v });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await hide(true);
  const played = (await log(page)).match.ms;
  await page.waitForTimeout(600);
  await hide(false);
  await page.waitForTimeout(300);
  await hide(true);
  const again = (await log(page)).match.ms;
  expect(again - played, 'only the time it was on screen').toBeGreaterThanOrEqual(250);
  expect(again - played).toBeLessThan(600);
  await hide(false);
  await page.evaluate(() => (window as any).__TC__.loadSave((window as any).__TC__.getSave()));
  await page.waitForSelector('[data-screen="journey"]');
  await page.waitForTimeout(700);
  await hide(true);
  expect((await log(page)).match.ms).toBe(again);
});

test('play notes: no connection, a broken receiver and a lost answer never hold up the game or double a note', async ({ page, context }) => {
  const player = await sayYes(page);
  await context.setOffline(true);
  await startMatch(page, { lineup: ['pip'] });
  await finish(page);
  expect((await waiting(page)).map((n) => n.kind)).toEqual(['match']);
  // Broken: every answer is an error. The note waits.
  await page.route(`${RECEIVER}/**`, (route) => route.fulfill({ status: 500, body: '{}' }));
  await context.setOffline(false);
  await toMap(page);
  await startMatch(page, { lineup: ['pip'] });
  await finish(page, false);
  expect(await waiting(page)).toHaveLength(2);
  // Slow: it takes the notes but the answer is lost, long after the end screen is up.
  await page.unroute(`${RECEIVER}/**`);
  let taken = 0;
  await page.route(`${RECEIVER}/**`, async (route) => { await new Promise((r) => setTimeout(r, 2500)); await route.fetch({ headers: { ...route.request().headers(), origin: 'http://localhost:4174' } }); taken++; await route.abort(); });
  await toMap(page);
  await startMatch(page, { lineup: ['pip'] });
  await finish(page);
  expect(taken, 'the end screen came first').toBe(0);
  await expect.poll(() => taken, { timeout: 15_000 }).toBeGreaterThan(0);
  expect(await waiting(page)).toHaveLength(3);
  await page.unroute(`${RECEIVER}/**`);
  // Back to normal: opening the game sends what waited, and each note is kept once.
  await page.reload();
  await expect.poll(async () => (await waiting(page)).length, { timeout: 20_000 }).toBe(0);
  const all = await stored(player);
  expect(all.map((n) => n.kind).sort()).toEqual(['match', 'match', 'match', 'progress']);
  expect(new Set(all.map((n) => n.id)).size).toBe(4);
});

test('play notes: deleting works at once online, and is remembered while offline', async ({ page, context }) => {
  const player = await sayYes(page);
  await openSettings(page);
  await tap(page, '[data-testid="share-see"]');
  await tap(page, '[data-testid="delete-shared"]');
  await tap(page, '[data-testid="confirm-ok"]');
  await expect.poll(() => kinds(player)).toEqual([]);
  await expect(page.locator('[data-testid="no-note"]')).toBeVisible();
  await expect(page.locator('[data-testid="delete-shared"]')).toHaveCount(0);
  // Sharing itself stays on, so the next match is sent as before.
  expect((await log(page)).answer).toBe('yes');
  await page.reload();
  await page.waitForSelector('[data-testid="splash"]', { state: 'detached', timeout: 15_000 });
  await page.evaluate(() => (window as any).__TC__.setTestScale(0.05));
  await startMatch(page, { lineup: ['pip'] });
  await finish(page);
  await expect.poll(() => kinds(player)).toEqual(['match']);
  await toMap(page);
  // Offline, and with sharing then turned off, it still happens later.
  await context.setOffline(true);
  await openSettings(page);
  await tap(page, '[data-testid="share-see"]');
  await tap(page, '[data-testid="delete-shared"]');
  await tap(page, '[data-testid="confirm-ok"]');
  await expect(page.locator('[data-testid="delete-waiting"]')).toBeVisible();
  await page.waitForTimeout(400);
  await page.touchscreen.tap(40, 40);
  await page.waitForSelector('[data-testid="share-sheet"]', { state: 'detached' });
  await tap(page, '[data-testid="share-notes"] [data-value="false"]');
  expect(await kinds(player)).toEqual(['match']);
  await context.setOffline(false);
  await page.reload();
  await expect.poll(() => kinds(player), { timeout: 20_000 }).toEqual([]);
  await expect.poll(async () => (await log(page)).player).toBeNull();
});

test('play notes: when storage is full, the notes give way and the save does not', async ({ page, context }) => {
  await sayYes(page);
  await context.setOffline(true);
  await startMatch(page, { lineup: ['pip'] });
  await finish(page);
  await toMap(page);
  expect(await waiting(page)).toHaveLength(1);
  await page.evaluate(() => {
    // A week or two of matches waiting to be sent, then not a character of room left.
    const [note] = JSON.parse(localStorage.getItem('ten-charms.playlog.outbox')!);
    localStorage.setItem('ten-charms.playlog.outbox', JSON.stringify(Array(100).fill(note)));
    let size = 1 << 20;
    let n = 0;
    while (size >= 1) { try { localStorage.setItem(`fill-${n}`, 'x'.repeat(size)); n++; } catch { size = Math.floor(size / 2); } }
  });
  await startMatch(page, { lineup: ['marigold', 'briar', 'hoot'] });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ten-charms.save')!));
  expect(saved.match?.lineup).toEqual(['marigold', 'briar', 'hoot']);
  expect(await waiting(page)).toEqual([]);
  expect((await log(page)).answer, 'her answer is kept').toBe('yes');
  await finish(page);
  expect((await page.evaluate(() => JSON.parse(localStorage.getItem('ten-charms.save')!))).match).toBeNull();
});

test('play notes: at most 300 wait, and the oldest go first', async ({ page, context }) => {
  await sayYes(page);
  await context.setOffline(true);
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('ten-charms.playlog')!);
    localStorage.setItem('ten-charms.playlog.outbox', JSON.stringify(Array.from({ length: 300 }, (_, i) => ({ ...state.last, id: `old-${i}` }))));
  });
  await startMatch(page, { lineup: ['pip'] });
  await finish(page);
  const all = await waiting(page);
  expect(all).toHaveLength(300);
  expect(all[0].id).toBe('old-1');
  expect(all[299].kind).toBe('match');
});

test('play notes: the Tower: a forfeit, a last heart, and ending a climb by choice', async ({ page }) => {
  const player = await sayYes(page);
  await towerSave(page, { place: 'crossroads', tower: { best: 4 } });
  await towerAt(page, { floor: 1, hearts: 3 });
  // Floor 1 won, floor 2 forfeited, then lost twice: the climb ends on its last heart.
  await openIntro(page);
  await beginFloor(page);
  await forceFloor(page, true);
  await tap(page, '[data-testid="climb"]');
  await page.waitForFunction(() => document.querySelectorAll('.ph-card.up').length === 3, null, { timeout: 20_000 });
  await beginFloor(page);
  await tap(page, '[data-testid="menu"]');
  await tap(page, '[data-testid="forfeit"]');
  await tap(page, '[data-testid="confirm-ok"]');
  for (const last of [false, true]) {
    await tap(page, '[data-testid="try-again"]');
    await page.waitForFunction(() => document.querySelectorAll('.ph-card.up').length === 3, null, { timeout: 20_000 });
    await beginFloor(page);
    await forceFloor(page, false);
    if (last) await page.waitForSelector('[data-testid="see-climb"]');
  }
  await expect.poll(async () => (await stored(player)).filter((n) => n.kind === 'climb').length).toBe(1);
  let all = await stored(player);
  const floors = all.filter((n) => n.kind === 'match').sort((a, b) => a.at - b.at);
  expect(floors.map((n) => [n.result, n.tower.floor, n.tower.attempt, n.tower.heartsBefore, n.tower.heartsAfter])).toEqual([['won', 1, 1, 3, 3], ['forfeit', 2, 1, 3, 2], ['lost', 2, 2, 2, 1], ['lost', 2, 3, 1, 0]]);
  const over = all.find((n) => n.kind === 'climb')!;
  expect(over).toMatchObject({ floor: 2, ended: 'hearts', cleared: 1, complete: true, newBest: false });
  expect(new Set([over.climb, ...floors.map((n) => n.tower.climb)]).size).toBe(1);
  // A new climb, ended by choice.
  await tap(page, '[data-testid="see-climb"]');
  await page.waitForSelector('[data-testid="runover"]');
  await page.waitForTimeout(600);
  await tap(page, '[data-testid="back-tower"]');
  await page.waitForSelector('[data-screen="tower"].ready');
  await openIntro(page);
  await beginFloor(page);
  await forceFloor(page, false);
  await tap(page, '[data-testid="back-tower"]');
  await page.waitForSelector('[data-screen="tower"].ready');
  await tap(page, '[data-testid="end-climb"]');
  await tap(page, '[data-testid="confirm-ok"]');
  await expect.poll(async () => (await stored(player)).filter((n) => n.kind === 'climb').length).toBe(2);
  all = await stored(player);
  const chosen = all.find((n) => n.kind === 'climb' && n.id !== over.id)!;
  expect(chosen).toMatchObject({ floor: 1, ended: 'choice', cleared: 0, complete: true });
  expect(chosen.climb).not.toBe(over.climb);
});

test('play notes: backup codes carry none of it, and a reset turns it off and can delete what was shared', async ({ page }) => {
  const player = await sayYes(page);
  await openSettings(page);
  await tap(page, '[data-testid="backup"]');
  const code = await page.locator('[data-testid="export-code"]').inputValue();
  const inside = Buffer.from(code.slice(code.indexOf('.') + 1), 'base64url').toString('utf8');
  expect(inside).toContain('"stats"');
  for (const secret of [player, (await stored(player))[0].code, 'playlog', 'answer']) expect(inside).not.toContain(secret);
  // Restoring it here changes nothing about sharing.
  await page.locator('[data-testid="import-code"]').fill(code);
  await tap(page, '[data-testid="import"]');
  await page.waitForTimeout(400);
  await tap(page, '[data-testid="confirm-ok"]');
  await page.waitForSelector('[data-testid="settings-screen"]', { state: 'detached' });
  expect(await log(page)).toMatchObject({ answer: 'yes', player });
  await openSettings(page);
  await tap(page, '[data-testid="reset"]');
  await page.waitForTimeout(400);
  await tap(page, '[data-testid="confirm-ok"]');
  await page.locator('[data-testid="reset-input"]').fill('RESET');
  await page.locator('[data-testid="reset-shared"]').check();
  await tap(page, '[data-testid="reset-confirm"]');
  await expect.poll(() => kinds(player)).toEqual([]);
  await expect.poll(() => log(page)).toMatchObject({ answer: 'no', player: null, forget: false });
});

test('play notes: a copy of the real game on this PC sends nothing, even after a yes', async ({ page, sent }) => {
  await page.addInitScript((save) => { if (!localStorage.getItem('ten-charms.save')) localStorage.setItem('ten-charms.save', JSON.stringify({ schema: 2, install: { dismissedAt: Date.now() }, ...save })); }, PLAYED);
  await page.goto('http://localhost:4175/');
  await tap(page, '[data-testid="share-yes"]');
  await ask(page).waitFor({ state: 'detached' });
  await page.waitForTimeout(800);
  expect(await waiting(page)).toHaveLength(1);
  expect(sent).toEqual([]);
});

test('play notes: the window and the sheet fit every size', async ({ page }, info) => {
  const dir = 'private/qa-screenshots/playlog';
  mkdirSync(dir, { recursive: true });
  const shot = async (name: string) => { await page.waitForTimeout(600); await page.screenshot({ path: `${dir}/${name}-${info.project.name}.png` }); };
  const fits = async (selector: string) => {
    const b = (await page.locator(selector).boundingBox())!;
    const v = page.viewportSize()!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(v.width);
    expect(b.y + b.height).toBeLessThanOrEqual(v.height);
    expect(b.height).toBeGreaterThanOrEqual(44);
    return b;
  };
  await openApp(page, PLAYED);
  await expect(ask(page)).toBeVisible();
  await shot('ask');
  const yes = await fits('[data-testid="share-yes"]');
  const no = await fits('[data-testid="share-no"]');
  // Two equally clear buttons: the same size and the same look.
  expect(Math.abs(yes.width - no.width)).toBeLessThan(1);
  expect(yes.height).toBe(no.height);
  const look = (id: string) => page.locator(`[data-testid="${id}"]`).evaluate((e) => { const s = getComputedStyle(e); return [s.backgroundColor, s.color, s.borderColor, s.fontSize, s.boxShadow]; });
  expect(await look('share-yes')).toEqual(await look('share-no'));
  await tap(page, '[data-testid="share-yes"]');
  await ask(page).waitFor({ state: 'detached' });
  await expect.poll(async () => (await log(page)).last).not.toBeNull();
  await openSettings(page);
  await page.locator('[data-testid="share-notes"]').scrollIntoViewIfNeeded();
  await shot('settings');
  await tap(page, '[data-testid="share-see"]');
  await shot('shared');
  await page.locator('[data-testid="delete-shared"]').scrollIntoViewIfNeeded();
  await shot('shared-end');
});

