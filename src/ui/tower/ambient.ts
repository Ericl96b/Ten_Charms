// Ambient life for the Crossroads and the Tower: drifting petals and clouds, butterflies, fireflies, twinkling stars.
// All of it is decoration: it never blocks and never takes a tap. Under Reduced Motion it stays still.
import { h } from '../dom.ts';
import { motion } from '../fx/motion.ts';
import { fill, type Frame } from './paint.ts';

/** Every running ambient loop, so a test can hold them all at one moment for a screenshot. */
const running = new Set<Animation>();
let frozenAt: number | null = null;

export function track(a: Animation): Animation {
  running.add(a);
  if (frozenAt !== null) { a.pause(); a.currentTime = frozenAt; }
  a.addEventListener('cancel', () => running.delete(a));
  a.addEventListener('finish', () => running.delete(a));
  return a;
}

/** Dev only (see src/dev/hooks.ts): holds every ambient loop, now and later, at `ms` into its cycle. */
export function freezeAmbientForTests(ms: number): void {
  if (!__DEV__) return;
  frozenAt = ms;
  for (const a of running) { a.pause(); a.currentTime = ms; }
}

/** A seeded spread, so the same screen always starts from the same layout. */
function spread(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type AmbientKind = 'petals' | 'clouds' | 'butterflies' | 'fireflies' | 'stars' | 'aurora' | 'pinkClouds' | 'runoverAurora';

/** Where a drawing's full size lies on its element: the drawing's box fills the element, and its margins hang out. */
const around = (box: [number, number], [x, y, w, high]: [number, number, number, number]): Frame =>
  [(100 * x) / box[0], (100 * y) / box[1], (100 * w) / box[0], (100 * high) / box[1]];
const FRAMES = {
  cloud: around([96, 40], [-3, -3, 102, 46]),
  petal: around([34.94, 34.94], [-3, -3, 41, 41]),
  butterfly: around([52.41, 43.67], [-3, -3, 59, 50]),
  firefly: around([7, 7], [-14.5, -14.5, 36, 36]),
  largeStar: around([36, 36], [-2, -2, 40, 40]),
  smallStar: around([28, 28], [-2, -2, 32, 32]),
  band: [0, -1.03, 100, 102.06] as Frame,
  runoverBand: [0, -59.35, 100, 218.7] as Frame,
};
const BANDS = ['sky-ribbon', 'sky-ribbon-2', 'sky-ribbon-3'];
const RUNOVER_BANDS = ['runover-band-a', 'runover-band-b', 'runover-band-c'];

export type AmbientOptions = {
  /** Places the layers without moving them one by one, for a layer that moves as a whole (the lift's parallax sky). */
  still?: boolean;
  /** Which cloud drawing each cloud shows. */
  clouds?: string;
  /** Starts a cloud, by its number, this many milliseconds further along its way. */
  lead?: Record<number, number>;
};

/** Starts the ambient layers asked for inside `host`. Returns a function that stops them. */
export function ambientLife(host: HTMLElement, kinds: AmbientKind[], seed = 7, opts: AmbientOptions = {}): () => void {
  const rand = spread(seed);
  const els: HTMLElement[] = [];
  const move = (el: HTMLElement, frames: Keyframe[], ms: number, delay: number) => {
    if (motion.reduced) return;
    const a = el.animate(frames, { duration: ms, delay: -delay, iterations: Infinity, easing: 'linear' });
    // Held part-way through its cycle, so a still layer starts spread out like the live sky.
    if (opts.still) a.pause();
    else track(a);
  };
  const add = (el: HTMLElement, frames: Keyframe[], ms: number, delay: number) => {
    host.append(el);
    els.push(el);
    move(el, frames, ms, delay);
  };
  for (const kind of kinds) {
    if (kind === 'clouds' || kind === 'pinkClouds') {
      for (let i = 0; i < 3; i++) {
        const w = 7 + rand() * 6;
        const top = 6 + rand() * 22;
        rand();
        // Clouds keep to the sky: the upper part of the view.
        const name = `cloud-${kind === 'pinkClouds' ? 'pink' : 'white'}.${(opts.clouds ?? 'aba')[i]}`;
        const el = fill(h('i.amb-cloud', { style: `width:${w}rem;top:${top}%` }), [{ name, frame: FRAMES.cloud }]);
        const ms = 70000 + rand() * 40000;
        const delay = rand() * 60000 + (opts.lead?.[i] ?? 0);
        // Held still, a cloud stands where its drift would have started.
        if (motion.reduced) el.style.transform = `translateX(${-14 + (62 * (delay % ms)) / ms}rem)`;
        add(el, [{ transform: 'translateX(-14rem)' }, { transform: 'translateX(48rem)' }], ms, delay);
      }
    }
    if (kind === 'petals') {
      for (let i = 0; i < 6; i++) {
        const el = fill(h('i.amb-petal', { style: `left:${rand() * 100}%;width:${0.9 + rand() * 0.6}rem` }), [{ name: `petal.${'abc'[i % 3]}`, frame: FRAMES.petal }]);
        const drift = (rand() - 0.5) * 12;
        add(el, [
          { transform: 'translate(0, -4rem) rotate(0deg)', opacity: 0 },
          { opacity: 0.9, offset: 0.1 },
          { transform: `translate(${drift}rem, 50vh) rotate(200deg)`, opacity: 0.8, offset: 0.55 },
          { transform: `translate(${drift * 0.4}rem, 105vh) rotate(380deg)`, opacity: 0 },
        ], 11000 + rand() * 7000, rand() * 14000);
      }
    }
    if (kind === 'butterflies') {
      for (let i = 0; i < 2; i++) {
        const el = h('i.amb-fly', { style: `top:${15 + rand() * 50}%;left:${rand() * 80}%` });
        const wings = [fill(h('i.amb-wings'), [{ name: 'butterfly.open', frame: FRAMES.butterfly }]), fill(h('i.amb-wings.half'), [{ name: 'butterfly.half', frame: FRAMES.butterfly }])];
        el.append(...wings);
        const ms = 9000 + rand() * 4000;
        const delay = rand() * 9000;
        add(el, [
          { transform: 'translate(0, 0)' }, { transform: 'translate(3rem, -2rem)', offset: 0.25 },
          { transform: 'translate(6rem, 1rem)', offset: 0.5 }, { transform: 'translate(2rem, 3rem)', offset: 0.75 },
          { transform: 'translate(0, 0)' },
        ], ms, delay);
        // The wings close halfway around each quarter of the flight, one drawing for the other.
        wings.forEach((w, half) => {
          const shown = (open: boolean) => (open === !half ? 1 : 0);
          move(w, [0, 0.125, 0.375, 0.625, 0.875, 1].map((offset, k) => ({ offset, opacity: shown(k % 2 === 0 || k === 5), easing: 'step-end' })), ms, delay);
        });
      }
    }
    if (kind === 'fireflies') {
      for (let i = 0; i < 6; i++) {
        const el = fill(h('i.amb-firefly', { style: `top:${10 + rand() * 75}%;left:${rand() * 95}%` }), [{ name: `firefly.${'ab'[i % 2]}`, frame: FRAMES.firefly }]);
        add(el, [{ opacity: 0.15, transform: 'translate(0,0)' }, { opacity: 1, transform: 'translate(.8rem,-1rem)', offset: 0.5 }, { opacity: 0.15, transform: 'translate(0,0)' }], 3200 + rand() * 2400, rand() * 3000);
      }
    }
    if (kind === 'stars') {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 10;
      for (let i = 0; i < 9; i++) {
        const at = `top:${3 + rand() * 60}%;left:${rand() * 96}%`;
        const w = 0.6 + rand() * 0.6;
        // The small drawing has fewer, firmer strokes.
        const large = w * rem >= 9;
        const el = fill(h('i.amb-star', { style: `${at};width:${w}rem` }), [{ name: `star.${large ? 'large' : 'small'}.${'abc'[i % 3]}`, frame: large ? FRAMES.largeStar : FRAMES.smallStar }]);
        add(el, [{ opacity: 0.25, transform: 'scale(.7)' }, { opacity: 1, transform: 'scale(1)', offset: 0.5 }, { opacity: 0.25, transform: 'scale(.7)' }], 2600 + rand() * 2600, rand() * 2600);
      }
    }
    if (kind === 'aurora' || kind === 'runoverAurora') {
      const over = kind === 'runoverAurora';
      for (let i = 0; i < 3; i++) {
        const el = fill(h('i.amb-aurora', { style: `top:${4 + i * 9}%` }), [{ name: (over ? RUNOVER_BANDS : BANDS)[i], frame: over ? FRAMES.runoverBand : FRAMES.band }]);
        add(el, [{ transform: 'translateX(-6%) skewY(-4deg)', opacity: 0.62 }, { transform: 'translateX(6%) skewY(3deg)', opacity: 0.72, offset: 0.5 }, { transform: 'translateX(-6%) skewY(-4deg)', opacity: 0.62 }], 16000 + i * 4000, i * 3000);
      }
    }
  }
  return () => { for (const el of els) { for (const a of el.getAnimations({ subtree: true })) a.cancel(); el.remove(); } };
}

/** The Crossroads' ambient life: drifting petals, and slowly moving clouds behind its hills. */
export function ambientLoop(layers: { petals: HTMLElement; clouds: HTMLElement }): () => void {
  const a = ambientLife(layers.petals, ['petals'], 11);
  // The second cloud starts further along, clear of the still cloud beside the gate.
  const b = ambientLife(layers.clouds, ['clouds'], 13, { clouds: 'aab', lead: { 1: 12658 } });
  return () => { a(); b(); };
}
