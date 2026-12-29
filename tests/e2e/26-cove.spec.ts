// Mermaid Cove: the map, the Tide and the Current at the table, Marisol's match, and the rewards.
import type { Page } from '@playwright/test';
import { expect, openApp, patch, startMatch, tap, test, waitIdle } from './helpers.ts';
import { settled } from './tower-helpers.ts';

type Rect = { left: number; top: number; right: number; bottom: number; name: string };
const overlap = (a: Rect, b: Rect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const SEEDS = { seed: 'ab'.repeat(16), botSeed: 'cd'.repeat(16), variant: 'cove' };
const BOSS = { ...SEEDS, lineup: ['otto', 'marisol', 'finn', 'barnaby'], mode: { kind: 'cove', stop: 'c3' }, cloth: 'tide-pool' };
const state = (page: Page) => page.evaluate(() => (window as any).__TC__.state());

/** Both earlier maps complete, and the Cove at a given point, open on its map. */
async function coveSave(page: Page, won: string[], stars = 1): Promise<void> {
  await page.evaluate(([order, n]) => {
    const t = (window as any).__TC__;
    const s = t.getSave();
    s.match = null;
    s.tutorial.done = true;
    s.backupPrompted = true;
    s.campaign.won = [true, true, true, true, true];
    s.campaign.stars = [3, 3, 3, 3, 3];
    const glade = ['g1', 'a1', 'b1', 'a2', 'b2', 'g2', 'g3'];
    s.glade = { ...s.glade, winOrder: glade, stars: Object.fromEntries(glade.map((id) => [id, 3])), fogLifted: true, revealSeen: true, liftScenePending: false, lastMap: 'cove' };
    s.tower = { ...s.tower, revealSeen: true };
    s.cove = { winOrder: order, stars: Object.fromEntries((order as string[]).map((id) => [id, n])), bestRounds: {} };
    t.loadSave(s);
  }, [won, stars] as const);
  await page.waitForSelector('[data-map="cove"]');
  await settled(page);
  await page.waitForFunction(() => !document.querySelector('.stop-cta') || !!document.querySelector('.stop-cta[data-side]'));
}

const stopState = (page: Page, id: string) => page.locator(`[data-testid="cove-${id}"]`).getAttribute('data-state');

test('cove: the map is remembered, a locked stop says what opens it, and the signpost leads back', async ({ page }) => {
  await openApp(page);
  await coveSave(page, ['c1']);
  await page.reload();
  await page.waitForSelector('[data-testid="splash"]', { state: 'detached', timeout: 15_000 });
  await page.waitForSelector('[data-map="cove"]');
  expect([await stopState(page, 'c1'), await stopState(page, 'l1'), await stopState(page, 'r1'), await stopState(page, 'c2'), await stopState(page, 'c3')]).toEqual(['won', 'current', 'open', 'locked', 'locked']);
  await expect(page.locator('[data-testid="cove-plate"]')).toContainText('1/21');
  await tap(page, '[data-testid="cove-c2"] .stop-btn');
  await expect(page.getByText('Win against Coral or Inka to open this stop.')).toBeVisible();
  await expect(page.locator('[data-testid="match-intro"]')).toHaveCount(0);
  await tap(page, '[data-testid="map-crossroads"]');
  await page.waitForSelector('[data-map="crossroads"]');
});

test('cove: the Play button and reward chip stay on screen and clear of everything, for every stop', async ({ page }) => {
  await openApp(page);
  const CURRENT: Record<string, string[]> = {
    c1: [], l1: ['c1'], l2: ['c1', 'l1'], r1: ['c1', 'l1', 'l2', 'c2', 'c3'], r2: ['c1', 'r1'], c2: ['c1', 'l1', 'l2'], c3: ['c1', 'l1', 'l2', 'c2'],
  };
  for (const [id, won] of Object.entries(CURRENT)) {
    await coveSave(page, won);
    await page.waitForTimeout(200);
    expect(await stopState(page, id)).toBe('current');
    const m = await page.evaluate(() => {
      const rect = (el: Element, name: string) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, name }; };
      const others: { left: number; top: number; right: number; bottom: number; name: string }[] = [];
      document.querySelectorAll('.cove-screen .gstop').forEach((stop) => {
        stop.querySelectorAll('.stop-medal, .stars, .name-plate, .boss-plate').forEach((el) => others.push(rect(el, `${stop.getAttribute('data-testid')} ${el.className}`)));
      });
      others.push(rect(document.querySelector('[data-testid="cove-plate"]')!, 'star plate'));
      others.push(rect(document.querySelector('.map-top')!, 'top bar'), rect(document.querySelector('.bottom-nav')!, 'bottom nav'));
      return { play: rect(document.querySelector('[data-testid="play"]')!, 'play'), chip: rect(document.querySelector('[data-testid="reward-chip"]')!, 'chip'), others, width: innerWidth, height: innerHeight };
    });
    for (const r of [m.play, m.chip]) {
      expect(r.left, `${id} ${r.name} left`).toBeGreaterThanOrEqual(0);
      expect(r.right, `${id} ${r.name} right`).toBeLessThanOrEqual(m.width);
      expect(r.top, `${id} ${r.name} top`).toBeGreaterThanOrEqual(0);
      expect(r.bottom, `${id} ${r.name} bottom`).toBeLessThanOrEqual(m.height);
      for (const o of m.others) expect(overlap(r, o), `${id}: ${r.name} overlaps ${o.name}`).toBe(false);
    }
  }
});

test('cove: low tide lends either of the top two discards, and high tide neither', async ({ page }) => {
  await openApp(page);
  await coveSave(page, ['c1', 'l1', 'l2', 'c2']);
  await page.evaluate(() => { const t = (window as any).__TC__; const s = t.getSave(); s.equipped.music = 'tidesong'; t.loadSave(s); });
  await tap(page, '[data-testid="cove-c1"] .stop-btn');
  await expect(page.locator('[data-testid="rule-tide"]')).toContainText('Rounds here start at low tide.');
  await expect(page.locator('[data-testid="rule-current"]')).toHaveCount(0);
  await tap(page, '[data-testid="begin"]');
  await page.waitForSelector('[data-screen="table"]');
  expect((await state(page)).tide.high).toBe(false);
  // From here on, a fixed deal: in a random one, someone can go out before her first turn.
  await coveSave(page, ['c1', 'l1', 'l2', 'c2']);
  await startMatch(page, { ...SEEDS, lineup: ['shelby', 'marigold'], mode: { kind: 'cove', stop: 'c1' } });
  await patch(page, `
    game.current = 0; game.stage = 'draw'; game.tide = { high: false, left: 4 };
    game.discardPile = [{ id: 901, kind: 'num', num: 4, suit: 'moss' }, { id: 902, kind: 'num', num: 9, suit: 'rose' }];
  `);
  await expect(page.locator('[data-testid="tide-meter"]')).toHaveText(/4\s*Low tide/);
  const before = (await state(page)).players[0].hand.length;
  await tap(page, '[data-testid="under-pile"]');
  await waitIdle(page);
  const after = await state(page);
  expect(after.players[0].hand.length).toBe(before + 1);
  expect(after.players[0].hand.some((c: any) => c.id === 901)).toBe(true);
  expect(after.discardPile.at(-1).id).toBe(902);
  expect((await page.evaluate(() => (window as any).__TC__.getSave())).charms).toContain('beachcomber');

  await patch(page, `game.stage = 'draw'; game.tide = { high: true, left: 3 };`);
  await expect(page.locator('[data-testid="tide-meter"]')).toHaveText(/3\s*High tide/);
  const held = (await state(page)).players[0].hand.length;
  await page.locator('[data-testid="discard-pile"]').click({ force: true });
  await expect(page.getByText('High tide! The discards are under water.')).toBeVisible();
  expect((await state(page)).players[0].hand.length).toBe(held);
});

test('cove: the Current waits for her card, survives a reload, and moves every card one seat to the left', async ({ page }) => {
  test.setTimeout(120_000);
  await openApp(page);
  await coveSave(page, ['c1', 'l1', 'l2', 'c2']);
  await startMatch(page, BOSS);
  await page.waitForSelector('[data-testid="boss-intro"]', { state: 'detached', timeout: 20_000 });
  await waitIdle(page);
  // Her discard is the last turn before the tide comes in.
  await patch(page, `
    game.current = 0; game.stage = 'play'; game.tide = { high: false, left: 1 };
    game.players.forEach((p) => { p.pendingSkip = false; });
    game.players[0].hand = [2, 3, 5, 8, 11].map((num, i) => ({ id: 910 + i, kind: 'num', num, suit: 'rose' }));
  `);
  await tap(page, '.hc[data-id="910"]');
  await tap(page, '[data-testid="discard-btn"]');
  await page.waitForFunction(() => { const s = (window as any).__TC__.state(); return s.stage === 'pass' && s.passing.slice(1).every((id: number | null) => id !== null); }, null, { timeout: 30_000 });
  await waitIdle(page);
  await page.reload();
  await page.waitForSelector('[data-testid="splash"]', { state: 'detached', timeout: 15_000 });
  await page.waitForSelector('[data-screen="table"]');
  await waitIdle(page);

  const waiting = await state(page);
  expect(waiting.stage).toBe('pass');
  expect(waiting.passing[0]).toBeNull();
  await expect(page.locator('[data-testid="primary"]')).toHaveText('Pass to Otto');
  await tap(page, '.hc[data-id="911"]');
  await tap(page, '[data-testid="primary"]');
  await page.waitForFunction(() => (window as any).__TC__.state().stage !== 'pass', null, { timeout: 15_000 });
  await waitIdle(page);
  const hers = (await state(page)).players[0].hand.map((c: any) => c.id);
  expect(hers).not.toContain(911);
  expect(hers).toContain(waiting.passing[4]);
});

test("cove: five fit at Marisol's table, with nothing over the piles, the tide meter or the players", async ({ page }) => {
  await openApp(page);
  await coveSave(page, ['c1', 'l1', 'l2', 'c2']);
  await tap(page, '[data-testid="cove-c3"] .stop-btn');
  await expect(page.locator('[data-testid="match-intro"]')).toContainText('5 players');
  await expect(page.locator('[data-testid="rule-current"]')).toBeVisible();
  const sheet = await page.evaluate(() => {
    const all = [...document.querySelectorAll('[data-testid="match-intro"] .intro-portraits > *')].map((el) => el.getBoundingClientRect());
    return { n: all.length, left: Math.min(...all.map((r) => r.left)), right: Math.max(...all.map((r) => r.right)), width: innerWidth };
  });
  expect(sheet.n).toBe(4);
  expect(sheet.left).toBeGreaterThanOrEqual(0);
  expect(sheet.right).toBeLessThanOrEqual(sheet.width);
  await tap(page, '[data-testid="begin"]');
  await page.waitForSelector('[data-testid="boss-intro"]');
  await page.waitForSelector('[data-testid="boss-intro"]', { state: 'detached', timeout: 20_000 });
  await waitIdle(page);
  await patch(page, `
    game.current = 0; game.stage = 'draw'; game.tide = { high: false, left: 10 };
    game.discardPile = [{ id: 901, kind: 'num', num: 4, suit: 'moss' }, { id: 902, kind: 'num', num: 9, suit: 'rose' }];
  `);
  const m = await page.evaluate(() => {
    const rect = (sel: string, name: string) => [...document.querySelectorAll(sel)].map((el, i) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, name: `${name} ${i + 1}` }; });
    return {
      parts: [...rect('[data-testid^="chip-"]', 'player'), ...rect('[data-testid="draw-pile"]', 'draw pile'), ...rect('[data-testid="discard-pile"]', 'discard'), ...rect('[data-testid="under-pile"]', 'second discard'), ...rect('[data-testid="tide-meter"]', 'tide meter')],
      width: innerWidth, height: innerHeight,
    };
  });
  expect(m.parts.filter((p) => p.name.startsWith('player')).length).toBe(4);
  expect(m.parts.length).toBe(8);
  m.parts.forEach((a, i) => {
    expect(a.left, a.name).toBeGreaterThanOrEqual(0);
    expect(a.right, a.name).toBeLessThanOrEqual(m.width);
    for (const b of m.parts.slice(i + 1)) expect(overlap(a, b), `${a.name} overlaps ${b.name}`).toBe(false);
  });
});

test('cove: the water stands still under Reduced Motion, and flows without it', async ({ page }) => {
  await openApp(page);
  const picture = () => page.evaluate(() => document.querySelector<HTMLCanvasElement>('.cove-water')!.toDataURL());
  await coveSave(page, []);
  const flowing = await picture();
  await page.waitForTimeout(400);
  expect(await picture()).not.toBe(flowing);
  await page.evaluate(() => { const t = (window as any).__TC__; const s = t.getSave(); s.settings.reducedMotion = true; t.loadSave(s); });
  await page.reload();
  await page.waitForSelector('[data-testid="splash"]', { state: 'detached', timeout: 15_000 });
  await page.waitForSelector('[data-map="cove"]');
  await settled(page);
  await page.waitForTimeout(200);
  const still = await picture();
  await page.waitForTimeout(400);
  expect(await picture()).toBe(still);
});

test('cove flow: a whole match at Marisol\'s table plays to the end through the real controls', async ({ page }) => {
  test.setTimeout(170_000);
  await openApp(page);
  await coveSave(page, ['c1', 'l1', 'l2', 'c2']);
  await page.evaluate((o) => { const t = (window as any).__TC__; t.setTestScale(0.02); t.startMatch(o); t.autoplay(true); }, BOSS);
  await page.waitForSelector('[data-testid="continue"], [data-testid="back-map"]', { timeout: 150_000 });
  const names = await page.evaluate(() => (window as any).__TC__.events.map((e: any) => e.name));
  for (const n of ['tide.in', 'tide.out', 'tide.pass', 'tide.current']) expect(names, n).toContain(n);
  const s = await state(page);
  expect(s.stage).toBe('matchOver');
  expect(s.players.length).toBe(5);
});

test('cove flow: beating Marisol earns her stars, her card back and Tidecaller', async ({ page }) => {
  await openApp(page);
  await coveSave(page, ['c1', 'l1', 'l2', 'c2']);
  await page.evaluate(() => (window as any).__TC__.setTestScale(0.1));
  await startMatch(page, BOSS);
  await page.waitForSelector('[data-testid="boss-intro"]', { state: 'detached', timeout: 20_000 });
  await page.waitForFunction(() => { const t = (window as any).__TC__, s = t.state(); return t.idle() && s.current === 0 && (s.stage === 'draw' || s.stage === 'play'); }, null, { timeout: 60_000 });
  await patch(page, `
    const me = game.players[0];
    me.completed = [51, 52, 53, 54, 55, 56, 57, 58, 59]; me.phase = 60; me.laidDown = true;
    me.hand = [{ id: 900, kind: 'num', num: 2, suit: 'rose' }];
    game.round = 14; game.stage = 'play'; game.tide = { high: false, left: 6 };
  `);
  await tap(page, '.hc[data-id="900"]');
  await tap(page, '[data-testid="discard-btn"]');
  await page.waitForSelector('[data-testid="victory"]', { timeout: 30_000 });
  for (let i = 0; i < 100 && await page.locator('[data-testid="continue"]').count() === 0; i++) {
    for (const id of ['reveal', 'reveal-charm']) if (await page.locator(`[data-testid="${id}"]`).count()) await page.locator(`[data-testid="${id}"]`).first().click({ force: true });
    await page.waitForTimeout(100);
  }
  const save = await page.evaluate(() => (window as any).__TC__.getSave());
  expect(save.cove.winOrder).toContain('c3');
  expect(save.cove.stars.c3).toBe(3);
  expect(save.charms).toContain('tidecaller');
  expect(await page.evaluate(() => (window as any).__TC__.events.map((e: any) => e.name))).toContain('marisol.victory');
  await page.locator('[data-testid="continue"]').click();
  await page.waitForSelector('[data-map="cove"]');
  await expect(page.locator('[data-testid="cove-c3"]')).toHaveAttribute('data-state', 'won');
  await tap(page, '[data-testid="nav-collection"]');
  await expect(page.locator('[data-testid="item-coral-crown"]')).toHaveAttribute('data-unlocked', '1');
});
