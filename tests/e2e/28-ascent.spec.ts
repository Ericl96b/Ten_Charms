// The new Tower: the Secret Stair, Tower home, every rule, card, medallion and Guardian through real taps, Sable's
// stall, saving partway, Reduced Motion, the crowded table on the smallest phone, and performance.
import type { Page } from '@playwright/test';
import { expect, openApp, patch, tap, test, waitIdle } from './helpers.ts';
import { settled, towerSave } from './tower-helpers.ts';

const id = (page: Page, name: string) => page.locator(`[data-testid="${name}"]`);
const press = (page: Page, name: string) => tap(page, `[data-testid="${name}"]`);
const call = (page: Page, fn: string, arg?: unknown) => page.evaluate(([f, a]) => (window as any).__TC__[f as string](a), [fn, arg] as const);
const game = (page: Page) => page.evaluate(() => (window as any).__TC__.state());
const save = (page: Page) => page.evaluate(() => (window as any).__TC__.getSave());
const fired = (page: Page) => page.evaluate(() => (window as any).__TC__.events.map((e: any) => e.name) as string[]);
const speed = (page: Page, scale = 0.05) => call(page, 'setTestScale', scale);

async function ready(page: Page, tower: Record<string, unknown> = {}): Promise<void> {
  await openApp(page);
  await towerSave(page, { place: 'crossroads', tower });
  await page.waitForSelector('[data-map="crossroads"].ready');
}

type Table = { rule?: string; guardian?: string; floor?: number; foes?: string[]; packets?: string[]; medals?: string[]; progress?: Record<string, unknown>; climb?: Record<string, unknown> };
const FOES = ['mallow', 'finn', 'lumi'];

/** Sets up a climb with a known rule, table, cards and medallions. */
async function climbAt(page: Page, o: Table): Promise<void> {
  const foes = o.foes ?? ['mallow'];
  const guardian = o.guardian ?? 'marigold';
  await call(page, 'ascentSet', {
    progress: o.progress,
    climb: { floor: o.floor ?? 2, packets: o.packets ?? ['twin'], medallions: o.medals ?? [], ...(o.climb ?? {}) },
    set: { tier: 1, rule: o.rule ?? 'swap', guardian, tables: Array.from({ length: 10 }, (_, i) => (i === 9 ? [guardian, ...foes.slice(1)] : foes)) },
    seed: 'ab'.repeat(16), phases: [2, 31, 32],
  });
}

/** The same, then straight to the table, past any entrance. */
async function sit(page: Page, o: Table): Promise<void> {
  await speed(page);
  await climbAt(page, o);
  await call(page, 'ascentHome');
  await page.waitForSelector('[data-screen="ascent-home"]');
  await settled(page);
  await call(page, 'ascentFloor');
  await page.waitForSelector('[data-screen="table"]');
  await id(page, 'guardian-entrance').waitFor({ state: 'detached', timeout: 20_000 });
  await waitIdle(page);
}

const num = (cardId: number, n: number, suit = 'rose') => ({ id: cardId, kind: 'num', num: n, suit });
const HAND = [num(901, 2), num(902, 5, 'moss'), num(903, 8, 'honey'), num(904, 9), num(905, 11, 'moss')];
/** Her turn, with a known hand. Nothing the others do can come first. */
const mine = (stage: 'draw' | 'play', hand: unknown[] = HAND, more = '') => `
  game.current = 0; game.stage = '${stage}'; game.players.forEach((p) => { p.pendingSkip = false; });
  game.players[0].hand = ${JSON.stringify(hand)}; ${more}`;
const handIds = async (page: Page): Promise<number[]> => (await game(page)).players[0].hand.map((c: any) => c.id);

/* ---------- Getting there ---------- */

test('ascent: the Secret Stair leads to the classic Tower, and says so once to someone who has climbed it', async ({ page }) => {
  await ready(page, { best: 23 });
  await expect(id(page, 'xr-stair-note')).toHaveText('Your old climb is safe up the Secret Stair.');
  expect((await save(page)).ascent.stairSeen).toBe(true);
  await expect(id(page, 'xr-stair-note')).toHaveCount(0, { timeout: 10_000 });
  await expect(id(page, 'tower-best')).toHaveText('No climbs yet');
  const door = (await id(page, 'tower-enter').boundingBox())!;
  expect(Math.min(door.width, door.height)).toBeGreaterThanOrEqual(44);
  await id(page, 'tower-enter').click();
  await page.waitForSelector('[data-screen="tower"]');
  await expect(id(page, 'floor-chip')).toHaveText('Best 23');
  await press(page, 'tower-back');
  await page.waitForSelector('[data-map="crossroads"].ready');
  await settled(page);
  await page.waitForTimeout(900);
  await expect(id(page, 'xr-stair-note')).toHaveCount(0);
  await press(page, 'ascent-enter');
  await page.waitForSelector('[data-screen="ascent-home"]');
  await press(page, 'ascent-back');
  await page.waitForSelector('[data-map="crossroads"]');
});

test('ascent: someone new to the Tower gets no note about an old climb', async ({ page }) => {
  await ready(page);
  await page.waitForTimeout(1500);
  await expect(id(page, 'xr-stair-note')).toHaveCount(0);
  await expect(id(page, 'tower-enter')).toBeVisible();
});

test('ascent: Tower home shows the floor, the path, the rule and the medallions', async ({ page }) => {
  await ready(page);
  await call(page, 'ascentHome');
  await expect(id(page, 'ascent-floor')).toHaveText('A fresh climb');
  await expect(id(page, 'ascent-play')).toHaveText('Begin a climb');
  await expect(id(page, 'end-ascent')).toHaveCount(0);
  await climbAt(page, { floor: 7, rule: 'flower', guardian: 'hoot', foes: FOES, medals: ['raft', 'lily'], progress: { best: 14, petals: 12 }, climb: { hearts: 2 } });
  await call(page, 'ascentHome');
  await settled(page);
  await expect(id(page, 'ascent-floor')).toHaveText('Floor 7');
  await expect(id(page, 'ascent-tier')).toHaveText('Tier 1 · Rose Dawn');
  await expect(id(page, 'floor-chip')).toHaveText('Best 14');
  await expect(id(page, 'hearts')).toHaveAttribute('data-hearts', '2');
  await expect(id(page, 'rule-card')).toHaveText('Flower of the Round');
  await press(page, 'path');
  await expect(id(page, 'path-list').locator('> *')).toHaveCount(10);
  await expect(id(page, 'path-list')).toContainText('Professor Hoot');
  await page.locator('.backdrop').last().click({ position: { x: 5, y: 5 }, force: true });
  await page.waitForFunction(() => document.querySelectorAll('.sheet').length === 0);
  await press(page, 'end-ascent');
  await expect(page.getByRole('dialog')).toContainText('Your climb will end on Floor 7. Your best floor and your petals are kept.');
  await press(page, 'confirm-ok');
  await page.waitForSelector('[data-screen="runover"]');
  const s = await save(page);
  expect([s.ascent.climb, s.ascent.best, s.ascent.petals, s.ascent.history.length]).toEqual([null, 14, 12, 1]);
});

test('ascent flow: a climb from Floor 1 past a Guardian, with every choice on the way', async ({ page }) => {
  test.setTimeout(240_000);
  await ready(page);
  const classic = JSON.stringify((await save(page)).tower);
  await speed(page);
  await press(page, 'ascent-enter');
  await press(page, 'ascent-play');
  await expect(id(page, 'set-reveal')).toContainText('FLOORS 1 TO 10');
  await press(page, 'set-go');
  for (let floor = 1; floor <= 10; floor++) {
    await expect(id(page, 'intro-title')).toHaveText(floor === 10 ? 'Guardian Floor 10' : `Floor ${floor}`, { timeout: 30_000 });
    await press(page, 'begin-ascent-floor');
    await page.waitForSelector('[data-screen="table"]');
    await id(page, 'guardian-entrance').waitFor({ state: 'detached', timeout: 20_000 });
    await page.waitForFunction(() => { const t = (window as any).__TC__; return t.idle() || document.querySelector('[data-testid="teach-ok"]'); }, null, { timeout: 60_000 });
    if (await id(page, 'teach-ok').count()) await press(page, 'teach-ok');
    await waitIdle(page);
    await call(page, 'forceFloor', true);
    await expect(id(page, 'result-header')).toHaveText(floor === 10 ? 'Guardian defeated!' : `Floor ${floor} cleared!`, { timeout: 20_000 });
    await press(page, 'climb');
    if (floor % 3 === 0 || floor === 10) {
      await expect(id(page, 'offer')).toHaveAttribute('data-kind', floor === 10 ? 'packet' : 'medallion');
      await tap(page, '[data-testid="offer"] > :first-child');
      await press(page, 'offer-take');
    }
  }
  await expect(id(page, 'set-reveal')).toContainText('FLOORS 11 TO 20', { timeout: 30_000 });
  const s = await save(page);
  expect([s.ascent.climb.floor, s.ascent.climb.medallions.length, s.ascent.climb.packets.length, s.ascent.beaten.length]).toEqual([11, 3, 2, 1]);
  expect(s.ascent.petals).toBeGreaterThanOrEqual(10 * 3 + 5);
  expect(JSON.stringify(s.tower), 'the classic Tower is untouched').toBe(classic);
});

/* ---------- The four rules ---------- */

test('ascent flow: Wild Swap trades the exact card for a laid-down Wild, once a turn', async ({ page }) => {
  await ready(page);
  await sit(page, { rule: 'swap' });
  const wilds = [{ id: 950, kind: 'wild' }, { id: 951, kind: 'wild' }];
  await patch(page, mine('play', HAND, `
    game.players[1].laidDown = true;
    game.groups = [
      { id: 71, owner: 1, type: 'set', num: 5, cards: [{ card: ${JSON.stringify(num(960, 5))}, num: 5 }, { card: ${JSON.stringify(wilds[0])}, num: 5 }, { card: ${JSON.stringify(num(961, 5, 'honey'))}, num: 5 }] },
      { id: 72, owner: 1, type: 'run', num: 7, cards: [{ card: ${JSON.stringify(num(962, 7))}, num: 7 }, { card: ${JSON.stringify(wilds[1])}, num: 8 }, { card: ${JSON.stringify(num(963, 9))}, num: 9 }, { card: ${JSON.stringify(num(964, 10))}, num: 10 }] },
    ];`));
  await tap(page, '.hc[data-id="901"]');
  await expect(page.locator('.can-swap')).toHaveCount(0);
  await tap(page, '.hc[data-id="901"]');
  await tap(page, '.hc[data-id="902"]');
  await expect(page.locator('.can-swap')).toHaveCount(1);
  await expect(id(page, 'primary')).toHaveText('Swap for a Wild');
  await tap(page, '[data-testid="group-71"] .can-swap');
  await expect.poll(async () => await handIds(page)).toContain(950);
  await waitIdle(page);
  expect((await game(page)).groups[0].cards.map((c: any) => c.card.id)).toEqual([960, 902, 961]);
  // The 8 would fit the other Wild, but one swap is all a turn allows.
  await tap(page, '.hc[data-id="903"]');
  await expect(page.locator('.can-swap')).toHaveCount(0);
  expect(await fired(page)).toContain('twist.swap');
});

test('ascent flow: the Flower of the Round makes one number wild, and shows it', async ({ page }) => {
  await ready(page);
  await sit(page, { rule: 'flower' });
  const flower = (await game(page)).flowerNum;
  await expect(id(page, 'flower-tag')).toHaveText(String(flower));
  await patch(page, mine('play', [num(901, 3), num(902, 3, 'moss'), num(903, flower, 'honey'), num(904, 5), num(905, 6, 'moss'), num(906, 7), num(907, 8), num(908, 12, 'moss')].map((c, i) => (c.num === flower && i !== 2 ? { ...c, num: flower === 12 ? 11 : 12 } : c))));
  await expect(page.locator('.hc[data-id="903"] .bloom-mark')).toHaveCount(1);
  await press(page, 'flower-tag');
  await expect(id(page, 'tooltip')).toHaveText(`${flower}s are also wild this round.`);
  expect(await fired(page)).toContain('twist.flower');
});

test('ascent flow: the Market Stall sells from three cards and shuts the discards', async ({ page }) => {
  await ready(page);
  await sit(page, { rule: 'market' });
  await patch(page, mine('draw'));
  const before = (await game(page)).stall.map((c: any) => c.id);
  await id(page, 'discard-pile').click({ force: true });
  await expect(id(page, 'tooltip').or(page.locator('.tooltip')).first()).toBeVisible();
  expect((await handIds(page)).length).toBe(HAND.length);
  await press(page, 'stall-1');
  await expect.poll(async () => await handIds(page)).toContain(before[1]);
  await waitIdle(page);
  const after = (await game(page)).stall.map((c: any) => c.id);
  expect(after).toHaveLength(3);
  expect([after[0], after[2]]).toEqual([before[0], before[2]]);
  expect(after[1]).not.toBe(before[1]);
});

test('ascent flow: the Parting Gift passes one card to the next player before the round', async ({ page }) => {
  await ready(page);
  await sit(page, { rule: 'gift' });
  const [first] = await handIds(page);
  await expect(id(page, 'primary')).toHaveText('Pass to Mallow');
  await tap(page, `.hc[data-id="${first}"]`);
  await press(page, 'primary');
  await waitIdle(page);
  const hand = await handIds(page);
  expect(hand).not.toContain(first);
  expect(hand.length).toBeGreaterThanOrEqual(10);
});

/* ---------- The four new cards ---------- */

test('ascent flow: a Reverse turns the play, and the arrow with it', async ({ page }) => {
  await ready(page);
  await sit(page, { packets: ['reverse'], foes: FOES });
  await patch(page, mine('play', [...HAND, { id: 980, kind: 'reverse' }], 'game.dir = 1;'));
  await expect(id(page, 'direction')).not.toHaveClass(/back/);
  await tap(page, '.hc[data-id="980"]');
  await press(page, 'discard-btn');
  await expect(id(page, 'direction')).toHaveClass(/back/);
  expect((await game(page)).dir).toBe(-1);
  expect(await fired(page)).toContain('twist.reverse');
});

test('ascent flow: a Twin shows both its numbers and lays down as either', async ({ page }) => {
  await ready(page);
  await sit(page, { packets: ['twin'] });
  const twin = { ...num(970, 4, 'moss'), alt: 5 };
  // Phase 2 is a Set of 3 and a Run of 4. The Twin can only be the 5 of the set.
  await patch(page, mine('play', [num(901, 5), num(902, 5, 'honey'), twin, num(904, 7), num(905, 8, 'moss'), num(906, 9), num(907, 10, 'honey'), num(908, 1)]));
  await expect(page.locator('.hc[data-id="970"] .card')).toHaveAttribute('aria-label', /4.*5/);
  await press(page, 'suggest');
  await press(page, 'primary');
  await waitIdle(page);
  const g = await game(page);
  expect(g.players[0].laidDown).toBe(true);
  expect(g.groups.find((x: any) => x.owner === 0 && x.type === 'set').cards.map((c: any) => c.card.id).sort()).toEqual([901, 902, 970]);
});

test('ascent flow: a Seedling in her hand grows as her turn begins', async ({ page }) => {
  await ready(page);
  await sit(page, { packets: ['seedling'] });
  await patch(page, mine('play', [...HAND, { ...num(971, 3, 'honey'), growing: true }]));
  await expect(page.locator('.hc[data-id="971"] .grow-mark')).toHaveCount(1);
  await tap(page, '.hc[data-id="901"]');
  await press(page, 'discard-btn');
  await page.waitForFunction(() => { const g = (window as any).__TC__.state(); return g.current === 0 && g.stage === 'draw'; }, null, { timeout: 30_000 });
  await waitIdle(page);
  expect((await game(page)).players[0].hand.find((c: any) => c.id === 971).num).toBe(4);
  await expect(page.locator('.hc[data-id="971"]')).toContainText('4');
  expect(await fired(page)).toContain('twist.grow');
});

test('ascent flow: a Magpie fetches a card from the last five discards', async ({ page }) => {
  await ready(page);
  await sit(page, { packets: ['magpie'] });
  const pile = [1, 2, 3, 4, 6, 7].map((n, i) => num(920 + i, n, 'moonstone'));
  await patch(page, mine('draw', [...HAND, { id: 981, kind: 'magpie' }], `game.discardPile = ${JSON.stringify(pile)};`));
  await tap(page, '.hc[data-id="981"]');
  await expect(id(page, 'primary')).toHaveText('Send the Magpie');
  await press(page, 'primary');
  await expect(id(page, 'magpie-picker').locator('.pick-card')).toHaveCount(5);
  await press(page, 'pick-921');
  await expect.poll(async () => await handIds(page)).toContain(921);
  await waitIdle(page);
  expect(await handIds(page)).not.toContain(981);
  expect((await game(page)).stage).toBe('play');
});

/* ---------- Medallions ---------- */

test('ascent flow: the Spectacles, Lily Pad, Shell and Carrot each work once a round from the tray', async ({ page }) => {
  await ready(page);
  await sit(page, { medals: ['spectacles', 'lily', 'shell'] });
  await patch(page, mine('draw'));
  const top = (await game(page)).drawPile.slice(0, 2).map((c: any) => c.id);
  await press(page, 'tray');
  await press(page, 'use-spectacles');
  await expect(id(page, 'peek')).toHaveAttribute('data-id', String(top[0]));
  await waitIdle(page);
  await press(page, 'tray');
  await press(page, 'use-lily');
  await expect(id(page, 'lily-picker').locator('.pick-card')).toHaveCount(2);
  await press(page, `pick-${top[1]}`);
  await expect.poll(async () => await handIds(page)).toContain(top[1]);
  await waitIdle(page);
  expect(await handIds(page)).not.toContain(top[0]);
  const next = (await game(page)).drawPile[0].id;
  await press(page, 'tray');
  await press(page, 'use-shell');
  await press(page, 'pick-901');
  await expect.poll(async () => await handIds(page)).toContain(next);
  await waitIdle(page);
  expect(await handIds(page)).not.toContain(901);
  await press(page, 'tray');
  await expect(id(page, 'tray-shell')).toHaveClass(/spent/);
  await page.locator('[data-testid="use-shell"]').click();
  await expect(page.getByText('You have used it this round.')).toBeVisible();

  await sit(page, { medals: ['carrot'] });
  await patch(page, mine('draw', HAND, `
    const back = ${JSON.stringify(num(930, 6))};
    game.discardPile.push(back, ${JSON.stringify(num(931, 12))});
    game.history.push({ kind: 'discard', seat: 0, card: back });`));
  await press(page, 'tray');
  await press(page, 'use-carrot');
  await expect.poll(async () => await handIds(page)).toContain(930);
  await waitIdle(page);
  expect((await game(page)).stage).toBe('play');
});

test('ascent: a fourth medallion asks which one goes back', async ({ page }) => {
  await ready(page);
  await climbAt(page, { floor: 4, medals: ['raft', 'lily', 'ribbon'], climb: { offer: { kind: 'medallion', ids: ['carrot', 'bubble', 'pillow'] } } });
  await call(page, 'ascentHome');
  await settled(page);
  await press(page, 'ascent-play');
  await expect(id(page, 'offer')).toBeVisible();
  await press(page, 'offer-carrot');
  await press(page, 'offer-take');
  await expect(page.getByText('Tap the one that goes back.')).toBeVisible();
  await press(page, 'back-lily');
  await press(page, 'offer-take');
  await expect(id(page, 'offer')).toHaveCount(0);
  const climb = (await save(page)).ascent.climb;
  expect([climb.medallions.slice().sort(), climb.offer]).toEqual([['carrot', 'raft', 'ribbon'], null]);
});

/* ---------- Guardians ---------- */

const TABLES: Record<string, { title: string; trick: string; sign: string }> = {
  nightshade: { title: 'Nightshade', trick: 'Moth Veil', sign: '[data-testid="veil"]' },
  lunaria: { title: 'Lady Lunaria', trick: '', sign: '[data-testid="chip-crown"]' },
  marisol: { title: 'Queen Marisol', trick: 'The Tide and the Current', sign: '[data-testid="tide-meter"]' },
  marigold: { title: 'Marigold', trick: 'The Prize Wild', sign: '[data-testid="prize"]' },
  hoot: { title: 'Professor Hoot', trick: 'Open Book', sign: '[data-testid="open-1"] .card' },
  pip: { title: 'Pip Wide Awake', trick: 'Too Much Cocoa', sign: '[data-testid="cocoa-dots"]' },
};

for (const [who, want] of Object.entries(TABLES)) {
  test(`ascent: ${want.title} arrives in a painted scene, then the table shows the Guardian's trick`, async ({ page }) => {
    await ready(page);
    await climbAt(page, { floor: 10, guardian: who, foes: FOES });
    await speed(page, 0.5);
    await call(page, 'ascentFloor');
    const scene = id(page, 'guardian-entrance');
    await expect(scene).toHaveAttribute('data-guardian', who);
    await expect(id(page, 'guardian-title')).toHaveText(want.title);
    await expect(id(page, 'guardian-trick')).toContainText(want.trick);
    await expect(id(page, 'guardian-kicker')).toHaveText('GUARDIAN OF FLOOR 10');
    await speed(page);
    await scene.waitFor({ state: 'detached', timeout: 20_000 });
    await waitIdle(page);
    await expect(page.locator(want.sign).first()).toBeVisible();
    await expect(id(page, 'chip-crown')).toHaveCount(1);
    // Losing to them costs a heart, and they have the last word.
    await call(page, 'forceFloor', false);
    await expect(id(page, 'result-header')).toHaveText('Not this time');
    await expect(id(page, 'guardian-says')).toBeVisible();
    await press(page, 'try-again');
    await expect(id(page, 'intro-title')).toHaveText('Guardian Floor 10');
    const s = await save(page);
    expect([s.ascent.climb.hearts, s.ascent.met[who]]).toEqual([2, { met: 1, beaten: 0, last: 'them' }]);
  });
}

test('ascent: a tap skips a Guardian’s entrance, and Reduced Motion never floods the lift', async ({ page }) => {
  await ready(page);
  await climbAt(page, { floor: 10, guardian: 'marisol' });
  await call(page, 'ascentFloor');
  await expect(id(page, 'guardian-entrance')).toHaveAttribute('data-first', 'true');
  const since = Date.now();
  await id(page, 'guardian-entrance').click();
  await id(page, 'guardian-entrance').waitFor({ state: 'detached', timeout: 4000 });
  expect(Date.now() - since).toBeLessThan(4000);
  await waitIdle(page);
  await page.evaluate(() => { const t = (window as any).__TC__; const s = t.getSave(); s.settings.reducedMotion = true; s.match = null; s.ascent.met = {}; t.loadSave(s); });
  await page.reload();
  await page.waitForSelector('[data-testid="splash"]', { state: 'detached', timeout: 15_000 });
  const seen = (await fired(page)).length;
  await climbAt(page, { floor: 10, guardian: 'marisol' });
  await call(page, 'ascentFloor');
  await expect(id(page, 'guardian-title')).toBeVisible();
  await expect(page.locator('.ent-lift')).toHaveCount(0);
  await id(page, 'guardian-entrance').waitFor({ state: 'detached', timeout: 15_000 });
  await waitIdle(page);
  const after = (await fired(page)).slice(seen);
  expect(after).toContain('guardian.entrance');
  expect(after).not.toContain('marisol.wave');
  expect(after).not.toContain('marisol.flood');
});

/* ---------- Hearts, petals and saving ---------- */

test('ascent flow: the last heart ends the climb, and everything earned is kept', async ({ page }) => {
  await ready(page);
  await sit(page, { floor: 8, medals: ['ribbon'], progress: { petals: 20, best: 5 }, climb: { hearts: 1 } });
  await call(page, 'forceFloor', false);
  await press(page, 'see-climb');
  await expect(page.locator('[data-screen="runover"]')).toContainText('Floor 8');
  await expect(page.locator('[data-screen="runover"]')).toContainText('A new best!');
  const s = await save(page);
  expect([s.ascent.climb, s.ascent.best]).toEqual([null, 8]);
  expect(s.ascent.petals).toBeGreaterThanOrEqual(20);
});

test('ascent flow: petals buy a heart, a decoration and a card back from Sable, each once', async ({ page }) => {
  await ready(page);
  await climbAt(page, { progress: { petals: 125 }, climb: { hearts: 1 } });
  await call(page, 'ascentStall');
  await page.waitForSelector('[data-screen="stall"]');
  await settled(page);
  const open = async (good: string) => { await id(page, `good-${good}`).evaluate((e) => e.scrollIntoView({ block: 'center' })); await press(page, `good-${good}`); };
  const buy = async (good: string, left: number) => {
    await open(good);
    await press(page, 'stall-buy');
    await expect(id(page, 'stall-petals')).toHaveAttribute('data-petals', String(left));
    await page.waitForFunction(() => document.querySelectorAll('.sheet').length === 0);
  };
  await buy('heart', 95);
  await open('heart');
  await expect(id(page, 'stall-why')).toHaveText('Already mended once this climb.');
  await expect(id(page, 'stall-buy')).toBeDisabled();
  await page.locator('.backdrop').last().click({ position: { x: 5, y: 5 }, force: true });
  await page.waitForFunction(() => document.querySelectorAll('.sheet').length === 0);
  await buy('stargazer', 35);
  const price = Number((await id(page, 'good-cat').innerText()).match(/\d+/)![0]);
  if (price <= 35) {
    await buy('cat', 35 - price);
    expect((await save(page)).ascent.shown).toContain('cat');
  }
  await open('tower-garden');
  await expect(id(page, 'stall-why')).toContainText('more petals to go.');
  const s = await save(page);
  expect([s.ascent.climb.hearts, s.ascent.bought.includes('stargazer')]).toEqual([2, true]);
});

test('ascent: closing the game in the middle of a floor loses nothing', async ({ page }) => {
  await ready(page);
  await sit(page, { rule: 'market', guardian: 'hoot', floor: 10, foes: FOES, packets: ['twin', 'reverse'], medals: ['lily', 'raft'] });
  await patch(page, mine('draw'));
  await press(page, 'stall-0');
  await waitIdle(page);
  const before = await game(page);
  await page.reload();
  await page.waitForSelector('[data-testid="splash"]', { state: 'detached', timeout: 15_000 });
  await call(page, 'ascentHome');
  await settled(page);
  await press(page, 'ascent-play');
  await page.waitForSelector('[data-screen="table"]');
  await waitIdle(page);
  await expect(id(page, 'guardian-entrance')).toHaveCount(0);
  const after = await game(page);
  for (const key of ['players', 'stall', 'drawPile', 'discardPile', 'openIds', 'dir', 'stage', 'rules']) expect(after[key], key).toEqual(before[key]);
});

/* ---------- The table on a small phone ---------- */

test('ascent flow: with three opponents nothing overlaps, every control is a full tap, and the cards keep their room', async ({ page }) => {
  await ready(page);
  await call(page, 'startMatch', { lineup: FOES });
  await waitIdle(page);
  const room = (await id(page, 'laid').boundingBox())!.height;
  for (const t of [
    { rule: 'market', guardian: 'nightshade' }, { rule: 'market', guardian: 'marisol' }, { rule: 'flower', guardian: 'marigold' }, { rule: 'flower', guardian: 'hoot' }, { rule: 'swap', guardian: 'pip' },
  ]) {
    const at = `${t.rule} with ${t.guardian}`;
    await sit(page, { ...t, floor: 10, foes: FOES, packets: ['reverse', 'twin'], medals: ['lily', 'shell', 'raft'] });
    await patch(page, mine('draw'));
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => {
      const box = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.offsetParent !== null).map((e) => { const r = e.getBoundingClientRect(); return { sel, l: r.left, t: r.top, r: r.right, b: r.bottom }; });
      const laid = document.querySelector('[data-testid="laid"]')!.getBoundingClientRect();
      const cut = [...document.querySelectorAll<HTMLElement>('.chip-info, .chip-count, .chip-phase')].filter((e) => e.offsetParent !== null && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent);
      // Each opponent's card count has to stay readable beside anything else on the chip.
      const hidden = [...document.querySelectorAll<HTMLElement>('.chip')].filter((chip) => {
        const count = chip.querySelector('.chip-count')?.getBoundingClientRect();
        const open = chip.querySelector('.open-cards')?.getBoundingClientRect();
        return count && open && open.width > 0 && count.right > open.left + 0.5 && count.bottom > open.top && count.top < open.bottom;
      }).length;
      return {
        row: [...box('[data-testid="tide-meter"]'), ...box('.token'), ...box('[data-testid="draw-pile"]'), ...box('.stall-card'), ...box('[data-testid="discard-pile"]')],
        taps: [...box('[data-testid="tray"]'), ...box('[data-testid="draw-pile"]'), ...box('.stall-card'), ...box('.token')],
        top: [...box('[data-testid="menu"]'), ...box('[data-testid="round-pill"]'), ...box('[data-testid="tray"]'), ...box('[data-testid="review"]')],
        laid: laid.height, cut, hidden, wide: document.documentElement.scrollWidth - window.innerWidth, width: window.innerWidth,
      };
    });
    for (const line of [m.row, m.top]) {
      const sorted = line.slice().sort((a, b) => a.l - b.l);
      for (let i = 1; i < sorted.length; i++) expect(sorted[i].l, `${at}: ${sorted[i - 1].sel} and ${sorted[i].sel}`).toBeGreaterThanOrEqual(sorted[i - 1].r - 1);
      expect(sorted[0].l, at).toBeGreaterThanOrEqual(0);
      expect(sorted.at(-1)!.r, at).toBeLessThanOrEqual(m.width);
    }
    for (const b of m.taps) expect(Math.min(b.r - b.l, b.b - b.t), `${at}: ${b.sel}`).toBeGreaterThanOrEqual(43.5);
    expect(m.laid, `${at}: room for laid-down cards`).toBeGreaterThanOrEqual(room - 1);
    expect([m.cut, m.hidden, m.wide], at).toEqual([[], 0, 0]);
  }
});

/* ---------- Performance ---------- */

test('12. performance: ascent: no main-thread task over 50 ms at home, in the reveal, the entrance or the stall', async ({ page }, info) => {
  test.setTimeout(150_000);
  await ready(page);
  await page.waitForTimeout(800);
  const longest = async (go: () => Promise<unknown>, done: () => Promise<unknown>) => {
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      const w = window as any;
      w.__gaps = [];
      w.__probe = true;
      const ch = new MessageChannel();
      let last = performance.now();
      ch.port1.onmessage = () => { const now = performance.now(); w.__gaps.push(now - last); last = now; if (w.__probe) ch.port2.postMessage(0); };
      ch.port2.postMessage(0);
    });
    await go();
    await done();
    return page.evaluate(() => { const w = window as any; w.__probe = false; return w.__gaps.reduce((most: number, gap: number) => Math.max(most, gap), 0) as number; });
  };
  await climbAt(page, { floor: 11, guardian: 'marisol', rule: 'market', climb: {}, progress: { bought: ['lanterns', 'cat'], shown: ['lanterns', 'cat'] } });
  // Opening a whole screen is judged as the classic Tower's smoothness is (22-tower-perf): on Chromium with the CPU at a
  // quarter of this machine's speed. WebKit on Windows draws in software, where every full-screen frame takes about
  // 47 ms, the classic home's too, so there the opening is only logged and home is judged once it has arrived.
  const cdp = info.project.name === 'android' ? await page.context().newCDPSession(page) : null;
  await cdp?.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const opening = await longest(() => call(page, 'ascentHome'), () => page.waitForTimeout(1500));
  await cdp?.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const home = await longest(async () => undefined, () => page.waitForTimeout(2500));
  const stall = await longest(() => call(page, 'ascentStall'), () => page.waitForTimeout(1200));
  await call(page, 'ascentSet', { climb: { floor: 11 }, set: { shown: false } });
  await call(page, 'ascentHome');
  await page.waitForSelector('[data-screen="ascent-home"]');
  await page.waitForTimeout(1200);
  const reveal = await longest(() => id(page, 'ascent-play').click(), () => page.waitForTimeout(3500));
  await expect(id(page, 'set-go')).toBeVisible();
  await climbAt(page, { floor: 10, guardian: 'marisol', foes: FOES });
  await call(page, 'ascentFloor');
  await expect(id(page, 'guardian-entrance')).toBeVisible();
  // Opening any table takes longer than this, so the entrance is timed from when it shows.
  const entrance = await longest(async () => undefined, () => id(page, 'guardian-entrance').waitFor({ state: 'detached', timeout: 20_000 }));
  console.log(`ascent: longest gaps: opening home ${opening.toFixed(0)} ms, home ${home.toFixed(0)} ms, reveal ${reveal.toFixed(0)} ms, stall ${stall.toFixed(0)} ms, entrance ${entrance.toFixed(0)} ms`);
  for (const [name, ms] of Object.entries({ home, reveal, stall, entrance, ...(cdp ? { opening } : {}) })) expect(ms, name).toBeLessThanOrEqual(50);
});
