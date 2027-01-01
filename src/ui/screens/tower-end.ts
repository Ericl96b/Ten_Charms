// After a Tower floor: the floor result (TOWER_SPEC.md §7.4) and, when a climb ends, the run-over screen (§7.5).
import { app, show } from '../app.ts';
import { icon } from '../art.ts';
import { sfx } from '../audio/audio.ts';
import { h } from '../dom.ts';
import { SOFT, SPRING, animate, confetti, finishAll, fx, motion } from '../fx/motion.ts';
import { closeAllSheets } from '../overlays.ts';
import type { MatchSummary } from '../../meta/progress.ts';
import type { SavedMatch } from '../../meta/save.ts';
import { startClimb, type ClimbEnd, type FloorOutcome } from '../../meta/tower.ts';
import { persist } from '../app.ts';
import { crackHeart, heartsRow, refillHeart } from '../tower/hearts.ts';
import { loadKit, wholeTower, type TowerKit } from '../tower/art.ts';
import { pictureEl, pictureUrl, preload, type Frame } from '../tower/paint.ts';
import { ambientLife } from '../tower/ambient.ts';
import { climbScene, prepareClimb } from '../tower/scenes.ts';
import { openFloorIntro, openTowerHome, towerMusic } from './tower.ts';
import type { Table } from '../table/table.ts';

/** The floor result, over the table, in the match-end style. */
export function towerResult(t: Table, match: SavedMatch, s: MatchSummary): void {
  closeAllSheets();
  const o = s.tower!;
  const won = o.won;
  fx(won ? 'tower.floorWon' : 'tower.floorLost');
  sfx(won ? 'victory' : 'defeat');
  const header = won ? (o.guardian ? 'Guardian defeated!' : `Floor ${o.floor} cleared!`) : 'Not this time';
  const sub = won
    ? (o.guardian ? (o.heartBack ? 'You won back a heart.' : 'Your hearts are full.') : `On to Floor ${o.floor + 1}`)
    : o.end ? 'That was your last heart.' : `You lost a heart. ${o.heartsAfter === 1 ? '1 heart left.' : `${o.heartsAfter} hearts left.`}`;
  // The hearts as they were, so the change plays here: a crack on a loss, a refill on a Guardian win.
  const hearts = heartsRow(o.heartsBefore, 'result');
  const buttons = won
    ? [h('button.btn.primary.play', { 'data-testid': 'climb', html: `${icon('play')}<span>Climb</span>`, onclick: () => climb(o) })]
    : o.end
      ? [h('button.btn.primary', { 'data-testid': 'see-climb', onclick: () => runOver(o.end!) }, 'See your climb')]
      : [
        h('button.btn.primary', { 'data-testid': 'try-again', onclick: () => void openTowerHome((home) => openFloorIntro(home)) }, 'Try again'),
        h('button.btn.secondary', { 'data-testid': 'back-tower', onclick: () => void openTowerHome() }, 'Back to the Tower'),
      ];
  // Have the next picture ready while this screen shows: the lift's after a win, the run-over's tower after a loss.
  if (won) void prepareClimb(o.floor, o.floor + 1).catch(() => undefined);
  else void prepareRunOver().catch(() => undefined);
  const card = h('div.tw-result-card', null,
    h('h1.title', { 'data-testid': 'result-header' }, header),
    h('p.sheet-text', { 'data-testid': 'result-sub' }, sub),
    hearts,
    h('div.re-actions.end.tw-actions', null, buttons),
  );
  const screen = h(`div.overlay-screen.tw-result.${won ? 'won' : 'lost'}`, { 'data-testid': 'floor-result', 'data-screen': 'floor-result' }, h('div.dim'), card);
  t.root.append(screen);
  void animate(card, [{ transform: 'translateY(60px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { ms: 480, ease: SOFT, fill: 'backwards' });
  void (async () => {
    await new Promise((r) => setTimeout(r, motion.reduced ? 0 : 520 * motion.testScale));
    if (!won) await crackHeart(hearts, o.heartsBefore - 1);
    else if (o.heartBack) await refillHeart(hearts, o.heartsBefore);
    t.autoHook?.();
  })();
  void match;
}

/** "Climb": the ascent, or the tier change after a Guardian, then Tower home with the next floor's intro open. */
async function climb(o: FloorOutcome): Promise<void> {
  closeAllSheets();
  fx('tower.climb');
  await climbScene(o.floor, o.floor + 1);
  await openTowerHome((home) => openFloorIntro(home));
}

/* ---------- Run over ---------- */

/** Where the lights end, as a fraction of the way from the base to the flag. */
export function lightsFraction(end: ClimbEnd): number {
  if (end.newBest || end.oldBest <= 0) return 1;
  return Math.max(0, Math.min(1, end.floor / end.oldBest));
}

/** The whole tower's base and flag, in its own units, for the fairy lights. */
const BASE_Y = 1036;
const FLAG_Y = 52;

/** A bulb's drawing with its soft light, in the tower's units. */
const BULB = 31.05;

/** A gold wire winding up the tower's front in swags, from the base to the flag, with a bulb every few steps. */
export function fairyLights(kit: TowerKit, fraction: number): { svg: string; topY: number; bulbs: number } {
  const stopY = BASE_Y - fraction * (BASE_Y - FLAG_Y);
  const pts: { x: number; y: number }[] = [];
  const turns = 13;
  for (let i = 0; i <= turns * 12; i++) {
    const t = i / (turns * 12);
    const y = BASE_Y - t * (BASE_Y - FLAG_Y);
    // Narrower toward the roof, as the tower is.
    const half = y < 330 ? 30 + (y - FLAG_Y) * 0.25 : 96;
    const x = Math.sin(t * turns * Math.PI) * half;
    if (y < stopY - 0.5) break;
    pts.push({ x, y: y + Math.abs(Math.cos(t * turns * Math.PI)) * 6 });
  }
  let bulbs = '';
  let n = 0;
  for (let i = 3; i < pts.length; i += 4) {
    const p = pts[i];
    const name = n % 2 ? 'bulb-pink' : 'bulb-gold';
    const { x, y, w, h: high, canvas } = kit.pieces[name];
    const unit = BULB / canvas![0];
    bulbs += `<image class="bulb" href="${pictureUrl(kit, name)}" x="${(p.x - BULB / 2 + x * unit).toFixed(1)}" y="${(p.y + 2 - BULB / 2 + y * unit).toFixed(1)}" width="${(w * unit).toFixed(1)}" height="${(high * unit).toFixed(1)}"/>`;
    n++;
  }
  return { svg: pencilWire(pts) + bulbs, topY: pts.length ? pts[pts.length - 1].y : BASE_Y, bulbs: n };
}

/** The wire in gold pencil: short pulls along its line, each firm at its start and lifted at its end. */
function pencilWire(pts: { x: number; y: number }[]): string {
  if (pts.length < 2) return '';
  const line = pts.map((p, i) => ({ x: p.x + 0.3 * Math.sin(i * 1.9), y: p.y + 0.35 * Math.sin(i * 1.3 + 1) + 0.2 * Math.sin(i * 2.9) }));
  const last = line.length - 1;
  const at = (t: number) => {
    const i = Math.min(last - 1, Math.floor(t));
    return { x: line[i].x + (line[i + 1].x - line[i].x) * (t - i), y: line[i].y + (line[i + 1].y - line[i].y) * (t - i) };
  };
  let length = 0;
  for (let i = 1; i <= last; i++) length += Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y);
  const per = last / length;
  let out = '';
  for (let u = 0, n = 0; u < length - 2; n++) {
    const pull = 26 + 14 * Math.abs(Math.sin(n * 2.3));
    const width = 0.95 + 0.2 * Math.sin(n * 1.7);
    const off = 0.25 * Math.sin(n * 3.1);
    const one: string[] = [];
    const other: string[] = [];
    for (let k = 0; k <= 14; k++) {
      const f = k / 14;
      const t = Math.min(last, (u + pull * f) * per);
      const p = at(t);
      const a = at(Math.max(0, t - 0.05));
      const b = at(Math.min(last, t + 0.05));
      const m = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const nx = -(b.y - a.y) / m;
      const ny = (b.x - a.x) / m;
      const half = width * (f < 0.08 ? 0.7 + f * 3.75 : f < 0.55 ? 1 : 1 - (0.8 * (f - 0.55)) / 0.45);
      one.push(`${(p.x + nx * (half + off)).toFixed(2)} ${(p.y + ny * (half + off)).toFixed(2)}`);
      other.unshift(`${(p.x - nx * (half - off)).toFixed(2)} ${(p.y - ny * (half - off)).toFixed(2)}`);
    }
    out += `<path d="M${[...one, ...other].join('L')}Z" fill="${['#D9A441', '#CF9A3C', '#DDAA4C'][n % 3]}" opacity=".92"/>`;
    u += pull * 0.8;
  }
  return out;
}

/** The screen's pictures, loaded and decoded ahead of time, so the run-over never waits on them. */
export async function prepareRunOver(): Promise<TowerKit> {
  const kit = await loadKit();
  await preload(kit, ['whole', 'runover', 'runover-band-a', 'runover-band-b', 'runover-band-c', 'cloud-bank', 'flag-rays', 'bulb-pink', 'bulb-gold', 'cloud-white.a', 'cloud-white.b']);
  return kit;
}

/** Where the cloud's drawing lies on its element, in percent of it. */
const CLOUD: Frame = [-0.94, -2.9, 101.88, 105.81];

/** What the new Tower's climb adds to the run-over screen, and where its two buttons go. */
export type RunOverExtra = { rows: HTMLElement; again: () => void; back: () => void };

/** The run-over screen: the whole tower on a cloud under the Aurora, the lights, and the climb's numbers. */
export function runOver(end: ClimbEnd, extra?: RunOverExtra): void {
  closeAllSheets();
  void prepareRunOver().then((kit) => {
    const whole = wholeTower(kit);
    const frac = lightsFraction(end);
    const lights = fairyLights(kit, frac);
    const [, vy, , vh] = whole.viewBox.split(' ').map(Number);
    const art = h('div.ro-art', { 'data-testid': 'runover-tower' });
    const tower = h('div.ro-tower', { 'aria-hidden': 'true' }, pictureEl(kit, whole.piece));
    const lightLayer = h('div.ro-lights', { 'data-testid': 'fairy-lights', 'data-fraction': frac.toFixed(3), html: `<svg viewBox="${whole.viewBox}" aria-hidden="true">${lights.svg}</svg>` });
    // The light at the flag shines from behind the tower.
    const flagBurst = h('i.ro-burst', null, end.newBest ? pictureEl(kit, 'flag-rays') : null);
    const pct = (y: number) => `${((y - vy) / vh) * 100}%`;
    const floorPill = h('span.ro-pill.gold', { 'data-testid': 'pill-floor', style: `top:${pct(lights.topY)}` }, `Floor ${end.floor}`);
    const bestY = end.newBest
      ? BASE_Y - (end.oldBest > 0 ? end.oldBest / end.floor : 0) * (BASE_Y - FLAG_Y)
      : FLAG_Y;
    const bestPill = end.oldBest > 0
      ? h('span.ro-pill', { 'data-testid': 'pill-best', style: `top:${pct(bestY)}` }, end.newBest ? `Old best ${end.oldBest}` : `Best ${end.oldBest}`)
      : null;
    art.append(h('i.ro-cloud', null, pictureEl(kit, 'cloud-bank', CLOUD)), flagBurst, tower, lightLayer, floorPill);
    if (bestPill) art.append(bestPill);

    const stat = (value: string | number, label: string, id: string) => h('div.ro-stat', { 'data-testid': id }, h('b', null, String(value)), h('small', null, label));
    const card = h('div.ro-card', { 'data-testid': 'runover-card' },
      end.newBest ? h('div.ro-ribbon', { 'data-testid': 'new-best' }, 'A new best!') : null,
      h('p.ro-reached', null, 'Your climb reached'),
      h('h1.ro-floor', { 'data-testid': 'runover-floor' }, `Floor ${end.floor}`),
      h('div.ro-stats', null,
        stat(end.run.floorsCleared, 'Floors cleared', 'stat-floors'),
        stat(end.run.phasesCompleted, 'Phases completed', 'stat-phases'),
        stat(end.run.guardiansBeaten, 'Guardians beaten', 'stat-guardians'),
        stat(end.oldBest > 0 ? end.oldBest : '—', end.newBest ? 'Old best floor' : 'Best floor', 'stat-best'),
      ),
      extra?.rows,
      h('button.btn.primary.play', { 'data-testid': 'new-climb', html: `${icon('play')}<span>Start a new climb</span>`, onclick: extra?.again ?? (() => newClimb()) }),
      h('button.btn.secondary', { 'data-testid': 'back-tower', onclick: extra?.back ?? (() => void openTowerHome()) }, 'Back to the Tower'),
    );
    const life = h('div.ro-life');
    const root = h('div.screen.runover-screen.sky-aurora', { 'data-screen': 'runover', 'data-testid': 'runover', class: `${end.newBest ? 'new-best' : ''}${extra ? ' with-more' : ''}` },
      h('div.ro-sky', null, pictureEl(kit, 'runover')), life, art, card,
    );
    show(root, towerMusic());
    fx('tower.runOver');
    const stop = ambientLife(life, ['runoverAurora', 'stars', 'clouds'], 5);
    app.onLeave = () => stop();
    void playRunOver(root, { art, lightLayer, floorPill, bestPill, card, flagBurst, newBest: end.newBest });
  }).catch(() => undefined);
}

function newClimb(): void {
  const save = app.save;
  if (!save.tower.climb) startClimb(save);
  persist();
  fx('tower.climbStart');
  void openTowerHome((home) => openFloorIntro(home));
}

type RunOverParts = { art: HTMLElement; lightLayer: HTMLElement; floorPill: HTMLElement; bestPill: HTMLElement | null; card: HTMLElement; flagBurst: HTMLElement; newBest: boolean };

/** About 4 s (§9.7): the tower zooms out, the lights switch on upward, the flag bursts on a new best, the card rises. */
async function playRunOver(root: HTMLElement, p: RunOverParts): Promise<void> {
  const bulbs = [...p.lightLayer.querySelectorAll<SVGElement>('.bulb')];
  if (motion.reduced) {
    if (p.newBest) root.classList.add('burst');
    return;
  }
  let skipped = false;
  const skip = () => { skipped = true; finishAll(); };
  root.addEventListener('pointerdown', skip, { once: true });
  const s = motion.testScale * motion.factor;
  const wait = (ms: number) => (skipped ? Promise.resolve() : new Promise<void>((r) => setTimeout(r, ms * s)));
  for (const b of bulbs) b.style.opacity = '0';
  p.floorPill.style.opacity = '0';
  p.card.style.opacity = '0';
  void animate(p.art, [{ transform: 'scale(2.3) translateY(18%)' }, { transform: 'none' }], { ms: 1100, ease: SOFT });
  await wait(1100);
  fx('tower.lights');
  sfx('fairyTwinkle');
  bulbs.forEach((b, i) => { void animate(b, [{ opacity: 0 }, { opacity: 1 }], { ms: 160, delay: (i / Math.max(1, bulbs.length)) * 1400, fill: 'forwards' }).then(() => { b.style.opacity = '1'; }); });
  await wait(1400);
  for (const b of bulbs) b.style.opacity = '1';
  if (p.newBest) {
    fx('tower.newBest');
    sfx('newBest');
    root.classList.add('burst');
    void animate(p.flagBurst, [{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1.3)', opacity: 1, offset: 0.4 }, { transform: 'none', opacity: 1 }], { ms: 700, ease: SOFT });
    confetti(1800, 30);
  }
  p.floorPill.style.opacity = '1';
  void animate(p.floorPill, [{ transform: 'scale(.5)', opacity: 0 }, { transform: 'scale(1.1)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], { ms: 360, ease: SPRING });
  await wait(300);
  p.card.style.opacity = '1';
  await animate(p.card, [{ transform: 'translateY(40%)', opacity: 0 }, { transform: 'translateY(-3%)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], { ms: 600, ease: SPRING });
  root.removeEventListener('pointerdown', skip);
}
