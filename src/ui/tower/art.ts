// How the tower is put together from its drawn pictures (TOWER_SPEC.md §6). public/art/kit.json lists the pictures; this
// file only chooses and places them, and paint.ts draws them. Every floor's look is fixed by its number.
// No browser code, so it runs in tests.
import { createRng, shuffle } from '../../engine/rng.ts';

/** Left, top, width and height, in a picture's own pixels. */
export type Box = [number, number, number, number];
export type KitPiece = {
  /** Under public/art/. */
  file: string;
  /** Where the picture's corner lies from the piece's own 0, 0, in its pixels, and its size. */
  x: number; y: number; w: number; h: number;
  /** The full size, for a picture whose empty edges were cut off. */
  canvas?: [number, number];
  /** A side line's x, unit by unit from the floor's top down: the wall is cut along it. */
  clip?: number[];
  glass?: Box;
  boxes?: { crown: Box; door: Box; banners: Box[]; roses: Box[] };
};
export type TowerKit = {
  /** Pixels in the tower's pictures for one unit. */
  scale: number;
  bands: string[];
  decor: string[];
  windowDy: Record<WindowDesign, { lit: number; dark: number }>;
  /** The floors whose vines are cut short at the tower's foot. */
  footVines: number[];
  /** Where the long vines end in a bare stem, from their floor's top; a leaf goes there. */
  stemTips: Record<string, [number, number]>;
  crossroads: { tower: string; viewBox: string; skyAbove: number };
  refs: {
    floors35to41: Record<string, { band: number | null; top: number; h: number; window: { design: WindowDesign; state: 'lit' | 'dark'; x: number } | null; decor: number | null }>;
    whole: { viewBox: string; floorsTop: number; floors: number };
    cage: { viewBox: string };
  };
  pieces: Record<string, KitPiece>;
};

export const WINDOW_DESIGNS = ['arched', 'shuttered', 'rose', 'balcony', 'lancets', 'lantern'] as const;
export type WindowDesign = (typeof WINDOW_DESIGNS)[number];
export type FloorState = 'climbed' | 'current' | 'ahead';

/** Floor heights in the art's units. The tower is 200 wide, from -100 to 100. */
export const FLOOR_H = 92;
export const GUARDIAN_H = 118;
export const TOWER_W = 200;
/** The design's own spot in the references, so a window sits slightly off center as drawn. */
const WINDOW_X: Record<WindowDesign, number> = { arched: 1.3, shuttered: -19.7, rose: -20.6, balcony: -6, lancets: 17.8, lantern: 2.2 };

const ART_SEED = '7a0e3c5d1b2f48699e0c7a5b3d1f2e48';
const isGuardian = (n: number) => n % 10 === 0;

/** A stable 32-bit hash of a floor number and a purpose. */
function hash(n: number, salt: number): number {
  const rng = createRng(ART_SEED, (n * 16 + salt) >>> 0);
  return rng.next();
}

/**
 * The window design of an ordinary floor. Floors come in runs of six, each run a seeded shuffle of the six designs;
 * where a run would start with the design the run before ended on, its first two swap. So neighbouring floors never
 * share a design, and floor N looks the same in every climb.
 */
export function windowDesign(n: number): WindowDesign {
  const run = Math.floor(n / 6);
  const at = n % 6;
  const order = (r: number) => shuffle([...WINDOW_DESIGNS], createRng(ART_SEED, 0x40000000 + r));
  const mine = order(run);
  if (run > 0 && mine[0] === order(run - 1)[5]) [mine[0], mine[1]] = [mine[1], mine[0]];
  return mine[at];
}

export type FloorLook = {
  floor: number;
  guardian: boolean;
  band: number;
  design: WindowDesign | null;
  /** Where the window sits across the floor, from the center. */
  x: number;
  decor: number | null;
};

/** Everything about how floor N looks, from its number alone. */
export function floorLook(n: number, kit: Pick<TowerKit, 'bands' | 'decor'>): FloorLook {
  if (isGuardian(n)) return { floor: n, guardian: true, band: -1, design: null, x: 0, decor: hash(n, 3) % 3 === 0 ? null : hash(n, 4) % kit.decor.length };
  const design = windowDesign(n);
  const jitter = ((hash(n, 1) % 61) - 30) / 10;
  // Some stretches of the tower are bare stone: about one floor in six has no vines.
  const bare = hash(n, 3) % 6 === 0;
  return { floor: n, guardian: false, band: hash(n, 2) % kit.bands.length, design, x: WINDOW_X[design] + jitter, decor: bare ? null : hash(n, 4) % kit.decor.length };
}

export const floorHeight = (n: number) => (isGuardian(n) ? GUARDIAN_H : FLOOR_H);

export function floorState(n: number, current: number): FloorState {
  return n < current ? 'climbed' : n === current ? 'current' : 'ahead';
}

const round = (v: number) => Math.round(v * 10) / 10;
const two = (n: number) => String(n).padStart(2, '0');

/** Which drawing of a repeated part a floor gets, so that neighbours differ. */
const VARIANT = {
  shadeRight: (n: number) => 'abc'[n % 3], shadeLeft: (n: number) => 'abc'[(n + Math.floor(n / 3)) % 3],
  edgeRight: (n: number) => 'abcd'[n % 4], edgeLeft: (n: number) => 'abc'[(n + Math.floor(n / 3) + 1) % 3],
  pink: (n: number) => 'abc'[n % 3], lav: (n: number) => 'ab'[n % 2],
};
/** Vines that hang over the ledge above them: one picture for each kind of ledge. */
const HANGING = [2, 3, 7, 8, 10, 11];
/** Vines whose roses lie over every other vine: their lower part is drawn last. */
const ROSES_LAST = [7, 10];
const ROSES_FROM = 50;
/** The middle of the gold pole beside the tower. */
export const POLE_X = 106.3;
/** How far the pole goes down below floor 1, into the ground behind the right bush. */
export const POLE_FOOT = 126;
/** How far the foot's picture reaches below floor 1. */
export const FOOT_H = 152;
/** The width shown: the tower with its vines, and with the bushes at its foot. */
export const ART_W = 220;
export const FOOT_W = 300;

export type StripOptions = {
  /** Replaces the look chosen by number, for drawing the reference floors exactly. */
  looks?: Partial<Record<number, Partial<FloorLook>>>;
  /** Forces a floor's lit or dark state, for the same reason. */
  states?: Partial<Record<number, 'lit' | 'dark'>>;
  /** Adds the tower's foot below floor 1. */
  foot?: boolean;
  /** Leaves room for the pole at POLE_X: the foot's wall ends there, and the right bush is a layer of its own. */
  pole?: boolean;
};

/** One picture in the strip, in tower units: x from -100 to 100, y from 0 at the top down. */
export type Part = {
  piece: string;
  x: number;
  y: number;
  /** The floor it belongs to; 0 for the tower's foot. */
  floor: number;
  /** The vines lie over the window's glow, and the right bush over the pole. */
  layer: 'behind' | 'vines' | 'bush';
  /** A wall is cut along its side lines and shaded at both sides; it runs on a little under its neighbours. */
  wall?: { h: number; flip: boolean; over: boolean; under: boolean; shades: string[]; sides: string[] };
  /** Draws only what lies left of, right of, above or below this many units. */
  left?: number; right?: number; above?: number; below?: number;
};

export type Strip = {
  /** Back to front, within each layer. */
  parts: Part[];
  height: number;
  /** Each floor's top, in the strip's units. */
  tops: Map<number, number>;
};

/** Floors `low` to `high`, the highest at the top: stone, side lines, fringes, ledges, windows, vines. */
export function towerStrip(kit: TowerKit, low: number, high: number, current: number, opts: StripOptions = {}): Strip {
  const floors: number[] = [];
  for (let n = high; n >= low; n--) floors.push(n);
  const tops = new Map<number, number>();
  let height = 0;
  for (const n of floors) { tops.set(n, height); height += floorHeight(n); }
  const seen = new Map<number, FloorLook>();
  const look = (n: number): FloorLook => {
    let l = seen.get(n);
    if (!l) seen.set(n, l = { ...floorLook(n, kit), ...(opts.looks?.[n] ?? {}) });
    return l;
  };
  /** Two floors in a row with the same wall: the upper one is drawn as its mirror image. */
  const mirrored = (n: number): boolean => n > 1 && !look(n).guardian && look(n - 1).band === look(n).band && !mirrored(n - 1);
  const foot = !!opts.foot && low === 1;
  const parts: Part[] = [];
  const add = (floor: number, piece: string, y: number, more: Partial<Part> = {}) => parts.push({ piece, x: 0, y, floor, layer: 'behind', ...more });
  // The ledge under a floor is lavender where it touches a Guardian floor, with a gold line on top, and under floor 1.
  const lavender = (n: number) => n === 1 || isGuardian(n) || isGuardian(n - 1);
  const ledge = (n: number) => (lavender(n) ? `ledge-lav.${VARIANT.lav(n)}` : `ledge-pink.${VARIANT.pink(n)}`);

  for (const [i, n] of floors.entries()) {
    const l = look(n);
    // One wall can't be mirrored without showing it, so it has a second drawing.
    const twin = mirrored(n);
    const second = twin && l.band === 3;
    add(n, l.guardian ? 'band-guardian' : `${kit.bands[l.band]}${second ? 'b' : ''}`, tops.get(n)!, {
      wall: {
        h: floorHeight(n), flip: twin && !second, over: i > 0, under: i < floors.length - 1,
        shades: l.guardian ? ['shade-full-guardian-right', 'shade-full-guardian-left'] : [`shade-full-right.${VARIANT.shadeRight(n)}`, `shade-full-left.${VARIANT.shadeLeft(n)}`],
        sides: l.guardian ? ['edge-full-guardian-right', 'edge-full-guardian-left'] : [`edge-full-right.${VARIANT.edgeRight(n)}`, `edge-full-left.${VARIANT.edgeLeft(n)}`],
      },
    });
  }
  if (foot) {
    add(0, 'foot', height, opts.pole ? { right: POLE_X } : {});
    if (opts.pole) add(0, 'foot-bush-right', height, { left: POLE_X });
  }
  for (const wall of parts.filter((p) => p.wall)) for (const side of wall.wall!.sides) add(wall.floor, side, wall.y);
  for (const n of floors.slice(1).reverse()) {
    add(n, lavender(n + 1) ? (isGuardian(n) ? 'fringe-lav.guardian' : 'fringe-lav') : `fringe-pink.${'bc'[n % 2]}`, tops.get(n)!);
  }
  for (const n of floors) {
    const bottom = tops.get(n)! + floorHeight(n);
    const name = ledge(n);
    add(n, name, bottom);
    if (lavender(n)) add(n, `ledge-gold.${name.slice(-1)}`, bottom - 1);
  }
  for (const n of floors) {
    const l = look(n);
    const top = tops.get(n)!;
    if (l.guardian) { add(n, 'guardian-door', top); continue; }
    const state = opts.states?.[n] ?? (floorState(n, current) === 'ahead' ? 'dark' : 'lit');
    add(n, `window-${l.design}-${state}`, round(top + kit.windowDy[l.design!][state]), { x: round(l.x) });
  }
  const last: Part[] = [];
  for (const n of floors) {
    const { decor } = look(n);
    if (decor === null) continue;
    const y = tops.get(n)!;
    const cut = foot && kit.footVines.includes(n);
    const name = cut ? `foot-vine-${n}` : HANGING.includes(decor) ? `${kit.decor[decor]}.${lavender(n + 1) ? 'lav' : 'pink'}` : kit.decor[decor];
    const vine: Part = { piece: name, x: 0, y, floor: n, layer: 'vines' };
    if (!ROSES_LAST.includes(decor)) parts.push(vine);
    else {
      parts.push({ ...vine, below: ROSES_FROM });
      last.push({ ...vine, above: ROSES_FROM });
    }
    const tip = kit.stemTips[`vine-${two(decor)}`];
    if (tip && !cut) add(n, 'stem-leaf', y + tip[1], { x: tip[0], layer: 'vines' });
  }
  parts.push(...last);
  if (foot) {
    add(0, 'foot-gold-over', height - 1, { layer: 'vines' });
    if (opts.pole) add(0, 'foot-bush-right', height, { layer: 'bush' });
  }
  return { parts, height, tops };
}

/** The whole tower, from its foot to its flag: one picture (§6.6). */
export function wholeTower(kit: TowerKit): { piece: string; viewBox: string } {
  return { piece: 'whole', viewBox: kit.refs.whole.viewBox };
}

/** The words on the Crossroads' blank sign boards, in the scene's units, with the little arrow to the north. */
export const SIGN_WORDS = '<g font-family="var(--display)" font-weight="800" fill="#5B2340" text-anchor="middle">'
  + '<g transform="translate(130 251.85) rotate(-4)"><text x="0" y="-19" font-size="10.8">Mermaid Cove</text>'
  + '<text x="0" y="-7" font-family="var(--ui)" font-size="7.2" letter-spacing="1.4" fill="#5B2340">MAP 3</text></g>'
  + '<g transform="translate(150 438)"><g transform="rotate(-6 0 -44)"><text x="-12" y="-40.5" font-size="9.4">The Tower</text></g>'
  + '<g transform="rotate(3 0 -24)"><path d="M-27 -20 v-9 M-30.5 -25.5 l3.5 -3.5 3.5 3.5" fill="none" stroke="#5B2340" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'
  + '<text x="-2.5" y="-20.9" font-size="8">The Cove</text></g></g></g>';

/** The reference floors 35 to 41 exactly as drawn, for checking the art against them. */
export function referenceStrip(kit: TowerKit): Strip {
  const looks: Record<number, Partial<FloorLook>> = {};
  const states: Record<number, 'lit' | 'dark'> = {};
  for (const [k, r] of Object.entries(kit.refs.floors35to41)) {
    const n = Number(k);
    looks[n] = r.window ? { band: r.band!, design: r.window.design, x: r.window.x, decor: r.decor } : { decor: r.decor };
    if (r.window) states[n] = r.window.state;
  }
  return towerStrip(kit, 35, 41, 37, { looks, states });
}

/* ---------- Loading ---------- */

let loading: Promise<TowerKit> | null = null;

/** The kit, fetched once and kept. The service worker precaches it and its pictures with the rest of the game. */
export function loadKit(): Promise<TowerKit> {
  loading ??= fetch('art/kit.json').then((r) => {
    if (!r.ok) throw new Error(`tower art ${r.status}`);
    return r.json() as Promise<TowerKit>;
  }).catch((e) => { loading = null; throw e; });
  return loading;
}
