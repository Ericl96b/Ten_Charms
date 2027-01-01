// How each Guardian of the new Tower arrives: a painted scene, their greeting, and their trick. Marisol's is the set
// piece. Her first visit stops the lift and floods it; afterwards she rides in on one wave.
import { GUARDIANS, type GuardianId } from '../../meta/ascent-data.ts';
import { greetingOf } from '../../meta/ascent.ts';
import { ascentOf } from '../../meta/save.ts';
import { app } from '../app.ts';
import { icon } from '../art.ts';
import { playMusic, sfx, type MusicId } from '../audio/audio.ts';
import { h, wait } from '../dom.ts';
import { SOFT, animate, finishAll, fx, motion, shake } from '../fx/motion.ts';
import type { Table } from '../table/table.ts';
import { loadKit } from '../tower/art.ts';
import { cageEl } from '../tower/paint.ts';
import { TRICK_ICON, picture, ready } from './parts.ts';

const MUSIC: Record<GuardianId, MusicId> = { nightshade: 'boss', lunaria: 'lunaria', marisol: 'marisol', marigold: 'boss', hoot: 'boss', pip: 'boss' };

/** About 4 s, or 6.5 for Marisol's first, and a tap skips it. Resolves when the table should begin. */
export async function guardianEntrance(t: Table, guardian: GuardianId, floor: number): Promise<void> {
  const a = ascentOf(app.save);
  const first = (a.met[guardian]?.met ?? 0) === 0;
  const g = GUARDIANS[guardian];
  const sea = guardian === 'marisol';
  const flood = sea && first && !motion.reduced;
  const overlay = h('div.boss-intro.asc-entrance', { 'data-testid': 'guardian-entrance', 'data-guardian': guardian, 'data-first': first ? 'true' : undefined });
  t.root.append(overlay);
  fx('guardian.entrance');

  let over = false;
  let skip = () => {};
  const skipped = new Promise<void>((resolve) => { skip = () => { over = true; resolve(); }; });
  overlay.addEventListener('pointerdown', () => skip());
  overlay.addEventListener('click', () => skip());
  /** Waits for the next beat of the scene, or not at all once it has been skipped. */
  const beat = async (ms: number) => { if (!over) await Promise.race([wait(ms * motion.factor * motion.testScale), skipped]); };

  const scene = h('div.ent-scene', null, picture(`scene-${guardian}`));
  const line = h('p.ent-line', { 'data-testid': 'guardian-line' }, g.lines[greetingOf(a, guardian)]);
  const trick = h('div.ent-trick', { 'data-testid': 'guardian-trick', html: icon(TRICK_ICON[guardian]) }, h('p', null, h('b', null, `${g.trick}. `), g.line));
  const crown = h('div.ent-trick', { html: icon('thorncrown') }, h('p', null, h('b', null, 'Thorned Crown. '), 'No one else can add to their groups.'));
  const words = h('div.ent-words', null, h('small.kicker', { 'data-testid': 'guardian-kicker' }, `GUARDIAN OF FLOOR ${floor}`), h('h1', { 'data-testid': 'guardian-title' }, g.title), line, trick, crown);
  const water = sea ? h('div.ent-water', { 'aria-hidden': 'true' }, picture('wave')) : null;
  scene.style.opacity = '0';
  words.style.opacity = '0';
  overlay.append(scene, water ?? '', words);
  await Promise.race([ready(`scene-${guardian}`, ...(sea ? ['wave'] : [])), wait(1500)]);

  const showWords = () => {
    words.style.opacity = '';
    void animate(words, [{ opacity: 0, transform: motion.reduced ? 'none' : 'translateY(2.4rem)' }, { opacity: 1, transform: 'none' }], { ms: 420, ease: SOFT, fill: 'backwards' });
  };
  const music = () => playMusic(MUSIC[guardian]);

  if (!over && motion.reduced) {
    sfx(sea ? 'bigWave' : 'bossIntro');
    scene.style.opacity = '';
    void animate(scene, [{ opacity: 0 }, { opacity: 1 }], { ms: 500, ease: 'linear', fill: 'backwards' });
    await beat(300);
    showWords();
    music();
    await beat(3400);
  } else if (!over && sea) {
    if (flood) await marisolFlood(overlay, water!, beat, () => over);
    if (!over) await waveBreaks(scene, water!, beat);
    music();
    if (!over) showWords();
    await beat(first ? 2600 : 2200);
  } else if (!over) {
    sfx('bossIntro');
    scene.style.opacity = '';
    void animate(scene, [{ opacity: 0 }, { opacity: 1 }], { ms: 600, ease: 'linear', fill: 'backwards' });
    void animate(scene.firstElementChild!, [{ transform: 'scale(1.14) translateY(3%)' }, { transform: 'none' }], { ms: 1500, ease: SOFT, fill: 'backwards' });
    await beat(850);
    showWords();
    await beat(500);
    music();
    await beat(2700);
  }
  music();
  finishAll();
  overlay.style.pointerEvents = 'none';
  if (sea && !motion.reduced && !over) await drain(overlay, scene, words, water!);
  else await animate(overlay, [{ opacity: 1 }, { opacity: 0 }], { ms: 260 });
  overlay.remove();
}

type Beat = (ms: number) => Promise<void>;

/** The lift stops early, the light through it turns sea green, and water climbs the glass. */
async function marisolFlood(overlay: HTMLElement, water: HTMLElement, beat: Beat, over: () => boolean): Promise<void> {
  fx('marisol.flood');
  const cage = cageEl(await loadKit(), 'ent-cage');
  const green = h('div.ent-green');
  const lift = h('div.ent-lift', null, cage, green);
  overlay.prepend(lift);
  water.style.transform = 'translateY(100%)';
  void animate(cage, [{ transform: 'translate(-50%, 0) translateY(16%)' }, { transform: 'translate(-50%, 0)' }], { ms: 650, ease: 'ease-out' });
  sfx('liftRatchet');
  await beat(650);
  if (over()) { lift.remove(); return; }
  void shake(lift, 7, 320, 3);
  sfx('thornBlock');
  await beat(450);
  void animate(green, [{ opacity: 0 }, { opacity: 1 }], { ms: 800, ease: 'ease-in-out', fill: 'both' });
  sfx('bigWave');
  await beat(300);
  if (!over()) void animate(water, [{ transform: 'translateY(100%)' }, { transform: 'translateY(66%) rotate(-1.2deg)', offset: 0.4 }, { transform: 'translateY(40%) rotate(1deg)' }], { ms: 1150, ease: 'ease-in-out', fill: 'both' });
  await beat(1150);
  overlay.dataset.flooded = 'true';
  setTimeout(() => lift.remove(), 700 * motion.factor * motion.testScale);
}

/** One wave crosses the whole screen, and she is riding it when it falls. */
async function waveBreaks(scene: HTMLElement, water: HTMLElement, beat: Beat): Promise<void> {
  fx('marisol.wave');
  const from = water.parentElement?.dataset.flooded ? 'translateY(40%)' : 'translateY(100%)';
  if (!water.parentElement?.dataset.flooded) sfx('bigWave');
  void animate(water, [{ transform: from }, { transform: 'translateY(-22%)' }], { ms: 480, ease: 'cubic-bezier(.3,0,.4,1)', fill: 'both' });
  await beat(460);
  scene.style.opacity = '';
  void animate(scene.firstElementChild!, [{ transform: 'translateY(14%) scale(1.1)' }, { transform: 'none' }], { ms: 1000, ease: SOFT, fill: 'backwards' });
  void animate(water, [{ transform: 'translateY(-22%)' }, { transform: 'translateY(100%)' }], { ms: 820, ease: 'cubic-bezier(.5,0,.7,1)', fill: 'both' });
  await beat(700);
}

/** Water closes over the scene, then drains away to leave the table, and her tide on it. */
async function drain(overlay: HTMLElement, scene: HTMLElement, words: HTMLElement, water: HTMLElement): Promise<void> {
  fx('marisol.drain');
  sfx('cloudSwell');
  overlay.append(water);
  await animate(water, [{ transform: 'translateY(100%)' }, { transform: 'translateY(-22%)' }], { ms: 380, ease: 'ease-in', fill: 'both' });
  scene.remove();
  words.remove();
  overlay.style.background = 'transparent';
  await animate(water, [{ transform: 'translateY(-22%)' }, { transform: 'translateY(104%)' }], { ms: 620, ease: 'cubic-bezier(.5,0,.75,1)', fill: 'both' });
}
