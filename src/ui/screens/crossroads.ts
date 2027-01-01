// The Crossroads (TOWER_SPEC.md §2.5): a pink storybook fork, with Mermaid Cove's gate to the north and the Tower on
// its hill to the east. The Tower's classic climb is behind a small door beside it, the Secret Stair.
import { app, persist, show } from '../app.ts';
import { icon } from '../art.ts';
import { picture } from '../ascent/parts.ts';
import { sfx } from '../audio/audio.ts';
import { h } from '../dom.ts';
import { SOFT, animate, fx, motion } from '../fx/motion.ts';
import { ambientLoop } from '../tower/ambient.ts';
import { SIGN_WORDS, loadKit } from '../tower/art.ts';
import { appear, pictureEl } from '../tower/paint.ts';
import { ascentOf } from '../../meta/save.ts';
import { openAscentHome, prepareAscentHome } from './ascent.ts';
import { bottomNav, journey, mapMusic, mapTop } from './journey.ts';
import { openTowerHome } from './tower.ts';

/** The scene's own size, and where its landmarks are, in its units (measured from the approved art). */
const SCENE = { w: 390, h: 730 };
/** The sky's picture starts this far above the scene, for tall phones, and ends behind the hills. */
const SKY = { above: 150, h: (1164 * 390) / 1320 };
export const LANDMARKS = {
  gate: { l: 154, t: 140, r: 238, b: 231 },
  sign: { l: 76, t: 211, r: 175, b: 297 },
  signpost: { l: 111, t: 376, r: 175, b: 455 },
  tower: { l: 297, t: 89, r: 353, b: 310 },
  stair: { l: 225, t: 261, r: 295, b: 310 },
} as const;
const GAP = 10;
const EDGE = 16;

export function crossroadsScreen(opts: { pulseEnter?: boolean } = {}): HTMLElement {
  const save = app.save;
  const best = save.ascent?.best ?? 0;
  const classic = save.tower;
  const scene = h('div.xr-scene', { 'data-testid': 'xr-scene' });
  // Back to front: the sky with its still clouds, the moving clouds, and all that stands before them: hills, tower,
  // gate, roads and blank sign boards, with the words written on them here.
  const sky = h('div.xr-sky', { 'aria-hidden': 'true' });
  const clouds = h('div.xr-clouds');
  const land = h('div.xr-art', { 'aria-hidden': 'true' });
  const spots = {
    gate: h('button.xr-spot', { 'data-testid': 'xr-gate', 'aria-label': 'The gate to Mermaid Cove', onclick: () => map3() }),
    sign: h('button.xr-spot', { 'data-testid': 'xr-sign', 'aria-label': 'Mermaid Cove sign', onclick: () => map3() }),
    signpost: h('div.xr-mark', { 'data-testid': 'xr-signpost' }),
    tower: h('button.xr-spot', { 'data-testid': 'xr-tower', 'aria-label': 'The Tower', onclick: () => enter() }),
    stair: h('button.xr-spot.xr-stair', { 'data-testid': 'tower-enter', 'aria-label': classic.climb ? `The Secret Stair, to the classic Tower. Your climb is on Floor ${classic.climb.floor}.` : 'The Secret Stair, to the classic Tower', onclick: () => stair() }, picture('stair'), h('i.xr-lantern')),
  };
  const tag = h('div.xr-stair-tag', { 'data-testid': 'xr-stair-tag', 'aria-hidden': 'true' }, h('b', null, 'Secret Stair'), classic.climb ? h('small', null, `Floor ${classic.climb.floor} waits`) : null);
  scene.append(sky, clouds, land, spots.gate, spots.sign, spots.signpost, spots.tower, spots.stair, tag);
  const enterBtn = h('button.btn.primary.play.xr-enter', { 'data-testid': 'ascent-enter', onclick: () => enter(), html: `${icon('play')}<span>Enter</span>` });
  const card = h('div.xr-card', { 'data-testid': 'tower-card' },
    h('small.kicker', null, 'SIDE QUEST'),
    h('h2.xr-title', null, 'The Tower'),
    h('p.xr-best', { 'data-testid': 'tower-best', html: best > 0 ? `${icon('flag')}<span>Best floor ${best}</span>` : '<span>No climbs yet</span>' }),
    enterBtn,
  );
  const plate = h('div.xr-plate', { 'data-testid': 'xr-plate' }, 'The Crossroads');
  const petals = h('div.xr-petals.ambient');
  const root = h('div.screen.map-screen.crossroads-screen', { 'data-screen': 'journey', 'data-map': 'crossroads' },
    scene, petals, mapTop('crossroads'), plate, card, bottomNav('journey'),
  );

  function map3(): void {
    fx('crossroads.map3');
    sfx('pageTurn');
    save.glade.lastMap = 'cove';
    persist();
    show(journey(), mapMusic());
  }
  function enter(): void {
    fx('crossroads.enter');
    void openAscentHome();
  }
  function stair(): void {
    fx('crossroads.stair');
    sfx('pageTurn');
    void openTowerHome();
  }

  /**
   * The scene fills the width and rests on the bottom edge; on a short phone it starts at the top instead. The card
   * and name plate then go where they cover none of the landmarks.
   */
  const place = () => {
    const box = root.getBoundingClientRect();
    if (box.width === 0) return;
    const s = box.width / SCENE.w;
    const height = SCENE.h * s;
    const top = Math.max(0, box.height - height);
    Object.assign(land.style, { width: `${box.width}px`, height: `${height}px`, top: `${top}px` });
    // On a phone taller than the sky's picture, the picture stretches up to the top.
    const skyTop = Math.min(0, top - SKY.above * s);
    Object.assign(sky.style, { width: `${box.width}px`, top: `${skyTop}px`, height: `${top + (SKY.h - SKY.above) * s - skyTop}px` });
    const at = (r: { l: number; t: number; r: number; b: number }) => ({ l: r.l * s, t: top + r.t * s, r: r.r * s, b: top + r.b * s });
    for (const [k, el] of Object.entries(spots)) {
      const r = at(LANDMARKS[k as keyof typeof LANDMARKS]);
      Object.assign(el.style, { left: `${r.l}px`, top: `${r.t}px`, width: `${r.r - r.l}px`, height: `${r.b - r.t}px` });
    }
    // The door's name sits just above it, clear of the tower.
    const door = at(LANDMARKS.stair);
    tag.style.left = `${Math.min((door.l + door.r) / 2, at(LANDMARKS.tower).l - tag.offsetWidth / 2 - 2)}px`;
    tag.style.top = `${door.t - tag.offsetHeight}px`;
    const nav = root.querySelector<HTMLElement>('.bottom-nav')!.getBoundingClientRect();
    const tower = at(LANDMARKS.tower);
    const post = at(LANDMARKS.signpost);
    // The card sits right of the signpost and below the tower, as low as it fits above the bottom bar.
    const left = Math.max(post.r + GAP, box.width / 2 - 12);
    const width = Math.min(box.width - EDGE - left, 23 * remPx());
    card.style.width = `${width}px`;
    card.style.left = `${box.width - EDGE - width}px`;
    const bottom = nav.top - box.top - GAP;
    const cardTop = Math.max(tower.b + GAP, bottom - card.offsetHeight);
    card.style.top = `${cardTop}px`;
    // The name plate sits at the lower left, below the signpost.
    plate.style.left = `${EDGE}px`;
    plate.style.top = `${Math.max(post.b + GAP, Math.min(bottom - plate.offsetHeight, cardTop + card.offsetHeight - plate.offsetHeight - 12))}px`;
  };
  const opened = performance.now();
  void loadKit().then(async (kit) => {
    const pictures = [pictureEl(kit, 'crossroads-back'), pictureEl(kit, 'crossroads-front')];
    sky.append(pictures[0]);
    land.append(pictures[1], h('div.xr-words', { 'data-testid': 'xr-words', html: `<svg viewBox="${kit.crossroads.viewBox}">${SIGN_WORDS}</svg>` }));
    await Promise.all(pictures.map((p) => p.decode().catch(() => undefined)));
  }).catch(() => undefined).then(() => {
    root.classList.add('ready');
    for (const el of [sky, clouds, land]) appear(el, opened);
    // The Tower is one tap away: draw it while she looks around.
    setTimeout(() => { if (root.isConnected) void prepareAscentHome().catch(() => undefined); }, 400);
  });
  requestAnimationFrame(() => {
    place();
    void document.fonts.ready.then(() => { if (root.isConnected) place(); });
    window.addEventListener('resize', place);
    const stop = ambientLoop({ petals, clouds });
    app.onLeave = () => { window.removeEventListener('resize', place); stop(); };
    if (opts.pulseEnter) pulse(enterBtn);
    else if ((classic.best > 0 || classic.climb) && !save.ascent?.stairSeen) setTimeout(() => { if (root.isConnected) stairMoment(root, spots.stair); }, 700 * motion.testScale);
  });
  return root;
}

/** Once only, for someone with a climb or a best floor from before the door: its lantern lights, and it says what's there. */
function stairMoment(root: HTMLElement, door: HTMLElement): void {
  ascentOf(app.save).stairSeen = true;
  persist();
  fx('crossroads.stairMoment');
  sfx('fairyTwinkle');
  door.classList.add('lit');
  const note = h('div.xr-stair-note', { role: 'status', 'data-testid': 'xr-stair-note' }, 'Your old climb is safe up the Secret Stair.');
  root.append(note);
  const at = door.getBoundingClientRect();
  const box = root.getBoundingClientRect();
  note.style.top = `${at.bottom - box.top + 8}px`;
  void animate(note, [{ opacity: 0, transform: 'translateY(.8rem)' }, { opacity: 1, transform: 'none' }], { ms: 400, ease: SOFT });
  setTimeout(() => {
    void animate(note, [{ opacity: 1 }, { opacity: 0 }], { ms: 400 }).then(() => note.remove());
    door.classList.remove('lit');
  }, 4200);
}

function remPx(): number {
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 10;
}

/** The Enter button pulses gently twice, after the reveal lands. */
function pulse(el: HTMLElement): void {
  fx('crossroads.enterPulse');
  if (motion.reduced) return;
  void animate(el, [{ transform: 'scale(1)' }, { transform: 'scale(1.07)' }, { transform: 'scale(1)' }, { transform: 'scale(1.07)' }, { transform: 'scale(1)' }], { ms: 1400, ease: SOFT, delay: 300, ambient: true });
}
