// Mermaid Cove: the painted map, its moving water, and the seven stops on their stepping stones.
import { BOTS, COVE_STOPS, MARISOL_TITLE, TYPE_LABEL, UNLOCKABLES, coveStop, type CoveStop, type CoveStopId } from '../../content.ts';
import { coveOpenedAt, covePlayStop, coveStars, coveWon } from '../../meta/progress.ts';
import { app } from '../app.ts';
import { icon, portraitEl, warmTableArt } from '../art.ts';
import { drawCoveWater } from '../cove/water.ts';
import { h } from '../dom.ts';
import { fx, motion } from '../fx/motion.ts';
import { openSheet, tooltip } from '../overlays.ts';
import { bottomNav, centerOfStop, mapTop, placeCta, starsRow, startFromMode } from './journey.ts';

/** The painting's own size, and where each stop's portrait stands on it, in its pixels. */
const PAINTING = { w: 853, h: 1844 };
const SPOTS: Record<CoveStopId, { x: number; y: number }> = {
  c3: { x: 427, y: 398 },
  c2: { x: 427, y: 688 },
  l2: { x: 130, y: 806 },
  r2: { x: 723, y: 806 },
  l1: { x: 130, y: 1068 },
  r1: { x: 723, y: 1068 },
  c1: { x: 427, y: 1386 },
};
/** The water is redrawn this often, in ms. Fast enough to look smooth, slow enough to be kind to a battery. */
const FRAME = 33;

/** What the tide allows, in the words used everywhere: the match intro, the boss's entrance and the meter. */
export const TIDE_TEXT = {
  low: 'Low tide: draw either of the top two discards.',
  high: 'High tide: the discards are under water.',
  current: 'The Current: when the tide comes in, everyone passes one card to the left.',
};

function coveReward(id: CoveStopId): string | null {
  const items = UNLOCKABLES.filter((u) => u.req.kind === 'cove' && u.req.stop === id);
  if (items.length === 0) return null;
  const first = items[0];
  const label = first.type === 'mode' ? 'mode' : TYPE_LABEL[first.type].toLowerCase();
  return `${first.name} ${label}${items.length > 1 ? ` + ${items.length - 1} more` : ''}`;
}

function stopNode(stop: CoveStop, play: CoveStopId | null): HTMLElement {
  const save = app.save;
  const bot = BOTS[stop.featured];
  const boss = stop.id === 'c3';
  const won = coveWon(save, stop.id);
  const state = stop.id === play ? 'current' : won ? 'won' : coveOpenedAt(save, stop) !== null ? 'open' : 'locked';
  const locked = state === 'locked';
  const reward = state === 'current' ? coveReward(stop.id) : null;
  const spot = SPOTS[stop.id];
  const tap = () => {
    if (!locked) { coveIntro(stop.id); return; }
    const needs = stop.opensAfter.map((id) => BOTS[coveStop(id).featured].name);
    tooltip(node, `Win against ${needs.join(' or ')} to open this stop.`);
  };
  const node: HTMLElement = h('div.stop.gstop', {
    class: `${state} ${boss ? 'boss-stop' : ''}`,
    style: `left:${(spot.x / PAINTING.w) * 100}%;top:${(spot.y / PAINTING.h) * 100}%`,
    'data-testid': `cove-${stop.id}`, 'data-state': state,
  },
    won ? starsRow(save.cove.stars[stop.id] ?? 0) : null,
    h('button.stop-btn', { 'aria-label': `${stop.place}: ${bot.name}${locked ? ', locked' : ''}`, onclick: tap },
      h('div.stop-medal', null, portraitEl(stop.featured, boss || state === 'current' ? 'medium' : 'small')),
      locked ? h('span.lock-badge', { html: icon('lock') }) : null,
    ),
    boss
      ? h('div.boss-plate.cove-boss-plate', null, h('small', null, 'FINAL BOSS'), h('b', null, MARISOL_TITLE))
      : h('div.name-plate', null, bot.name),
    state === 'current' ? h('div.stop-cta', { 'data-testid': 'stop-cta' },
      h('button.btn.primary.play', { onclick: tap, 'data-testid': 'play', html: `${icon('play')}<span>Play</span>` }),
      reward ? h('div.reward-chip', { 'data-testid': 'reward-chip' }, `Win: ${reward}`) : null,
    ) : null,
  );
  return node;
}

export function coveMap(): HTMLElement {
  const save = app.save;
  const play = covePlayStop(save);
  const stars = coveStars(save);
  const stops = COVE_STOPS.map((s) => stopNode(s, play));
  const water = h('canvas.cove-water', { 'aria-hidden': 'true' }) as HTMLCanvasElement;
  const inner = h('div.map-inner.cove-inner', null,
    h('img.cove-painting', { src: 'art/cove/map.webp', alt: '', draggable: 'false' }),
    water,
    h('div.cove-plate', { class: stars === COVE_STOPS.length * 3 ? 'all-stars' : '', 'data-testid': 'cove-plate' },
      h('b', null, 'Mermaid Cove'), h('small', { html: `${icon('star')}<span>${stars}/${COVE_STOPS.length * 3}</span>` })),
    stops,
  );
  const scroller = h('div.map-scroll', { 'data-testid': 'map' }, inner);
  const root = h('div.screen.map-screen.cove-screen', { 'data-screen': 'journey', 'data-map': 'cove' },
    scroller,
    mapTop('cove'),
    bottomNav('journey'),
  );

  let frame = 0;
  let drawn = -Infinity;
  const size = () => {
    const d = Math.min(2, window.devicePixelRatio || 1);
    water.width = Math.round(water.clientWidth * d);
    water.height = Math.round(water.clientHeight * d);
    drawn = -Infinity;
    if (motion.reduced) drawCoveWater(water, 4);
  };
  const flow = (now: number) => {
    frame = requestAnimationFrame(flow);
    if (now - drawn < FRAME - 4 || water.width === 0) return;
    drawn = now;
    drawCoveWater(water, now / 1000);
  };
  requestAnimationFrame(() => {
    fx('cove.water');
    const target = stops[COVE_STOPS.findIndex((s) => s.id === (play ?? 'c3'))];
    const cta = target.querySelector<HTMLElement>('.stop-cta');
    const place = () => {
      if (!root.isConnected) return;
      size();
      if (cta) placeCta(scroller, target, cta, true);
      if (scroller.scrollHeight <= scroller.clientHeight) return;
      const middle = cta ? centerOfStop(scroller, target) : target.offsetTop;
      scroller.scrollTop = Math.max(0, middle - scroller.clientHeight / 2);
    };
    place();
    void document.fonts.ready.then(place);
    window.addEventListener('resize', place);
    if (!motion.reduced) frame = requestAnimationFrame(flow);
    app.onLeave = () => { window.removeEventListener('resize', place); cancelAnimationFrame(frame); };
  });
  return root;
}

export function tideChips(tide: 'low' | 'high' | null, current: boolean): HTMLElement {
  return h('div.rule-chips', null,
    h('span.rule-chip.tide', { 'data-testid': 'rule-tide', html: `${icon('wave')}<span>${TIDE_TEXT.low} ${TIDE_TEXT.high}${tide ? ` Rounds here start at ${tide} tide.` : ''}</span>` }),
    current ? h('span.rule-chip.tide', { 'data-testid': 'rule-current', html: `${icon('current')}<span>${TIDE_TEXT.current}</span>` }) : null,
  );
}

/** The Match Intro for a Cove stop. */
export function coveIntro(id: CoveStopId): void {
  const stop = coveStop(id);
  const save = app.save;
  const bot = BOTS[stop.featured];
  const reward = coveReward(id);
  const cloth = id === 'c3' ? 'tide-pool' : save.equipped.cloth;
  warmTableArt(save.equipped.back, cloth);
  const order = [stop.featured, ...stop.lineup.filter((b) => b !== stop.featured)];
  const pips = h('div.pips', { 'aria-label': `Difficulty ${bot.pips} of 5` });
  for (let i = 0; i < 5; i++) pips.append(h('i', { class: i < bot.pips ? 'on' : '' }));
  const sheet = openSheet(h('div.intro', { 'data-testid': 'match-intro' },
    h('div.intro-portraits', null, order.map((b, i) => portraitEl(b, i === 0 ? 'large' : 'medium'))),
    h('h2.intro-name', null, bot.name),
    h('p.intro-epithet', null, `“${bot.epithet}” · ${stop.format}`),
    h('p.sheet-text', null, bot.blurb),
    pips,
    tideChips(stop.tide, id === 'c3'),
    h('div.intro-facts', null,
      h('div', null, h('small', null, 'Your best'), starsRow(save.cove.stars[id] ?? 0)),
      reward ? h('div', null, h('small', null, 'Reward for winning'), h('b', null, reward)) : null,
    ),
    h('p.star-targets', { 'data-testid': 'star-targets' }, `2 stars: win in ${stop.stars.two} rounds or fewer · 3 stars: ${stop.stars.three} or fewer`),
    h('button.btn.primary.begin', {
      'data-testid': 'begin',
      onclick: () => {
        void sheet.close();
        startFromMode({ kind: 'cove', stop: id }, stop.lineup, 'cove', save.equipped.back, cloth);
      },
    }, 'Begin'),
  ));
}
