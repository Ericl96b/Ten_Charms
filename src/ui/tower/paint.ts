// Draws the tower from its pictures (see art.ts). A strip of floors is drawn once on canvases, at the pictures' own
// scale so no seam or pen line is resampled, and then only moved. Pictures are decoded before drawing starts, and the
// drawing is cut into short slices, so no step holds up the screen.
import { h } from '../dom.ts';
import { motion } from '../fx/motion.ts';
import { ART_W, FOOT_H, FOOT_W, POLE_FOOT, POLE_X, loadKit, referenceStrip, towerStrip, type KitPiece, type Part, type Strip, type TowerKit } from './art.ts';

type Pictures = Map<string, ImageBitmap | HTMLImageElement>;
/** Milliseconds of drawing before the screen gets a turn. */
const SLICE_MS = 6;
/** Pictures fetched and decoded side by side. */
const LANES = 4;

const src = (p: KitPiece) => `art/${p.file}`;
const breath = () => new Promise<void>((r) => setTimeout(r));

function piece(kit: TowerKit, name: string): KitPiece {
  const p = kit.pieces[name];
  if (!p) throw new Error(`no tower picture ${name}`);
  return p;
}

async function decoded(p: KitPiece): Promise<ImageBitmap | HTMLImageElement> {
  try {
    const r = await fetch(src(p));
    if (!r.ok) throw new Error(`${p.file} ${r.status}`);
    return await createImageBitmap(await r.blob());
  } catch {
    const img = new Image();
    img.src = src(p);
    await img.decode();
    return img;
  }
}

async function loadPictures(kit: TowerKit, names: Iterable<string>): Promise<Pictures> {
  const out: Pictures = new Map();
  const queue = [...new Set(names)];
  await Promise.all(Array.from({ length: LANES }, async () => {
    for (let n = queue.shift(); n; n = queue.shift()) out.set(n, await decoded(piece(kit, n)));
  }));
  return out;
}

function release(pictures: Pictures): void {
  for (const p of pictures.values()) if ('close' in p) p.close();
  pictures.clear();
}

/** The piece's 0, 0 lands on (x, y), in canvas pixels. */
function place(g: CanvasRenderingContext2D, kit: TowerKit, pictures: Pictures, name: string, x: number, y: number): void {
  const p = piece(kit, name);
  g.drawImage(pictures.get(name)!, x + p.x, y + p.y);
}

/** Draws one part of a strip whose top left corner is (left, top) in units. */
function drawPart(g: CanvasRenderingContext2D, kit: TowerKit, pictures: Pictures, part: Part, left: number, top: number): void {
  const S = kit.scale;
  const p = piece(kit, part.piece);
  const pic = pictures.get(part.piece)!;
  const x = Math.round((part.x - left) * S);
  const y = Math.round((part.y - top) * S);
  if (part.wall) {
    const { h: high, flip, over, under, shades, sides } = part.wall;
    const [right, leftSide] = sides.map((n) => piece(kit, n).clip!);
    const at = (v: number) => (v - left) * S;
    g.save();
    g.beginPath();
    // Down the left side line and up the right one, carried on straight past the floor's own top and bottom.
    g.moveTo(at(leftSide[0]), y - 9 * S);
    leftSide.forEach((v, u) => g.lineTo(at(v), y + u * S));
    g.lineTo(at(leftSide[leftSide.length - 1]), y + (leftSide.length + 10) * S);
    g.lineTo(at(right[right.length - 1]), y + (right.length + 10) * S);
    for (let u = right.length - 1; u >= 0; u--) g.lineTo(at(right[u]), y + u * S);
    g.lineTo(at(right[0]), y - 9 * S);
    g.closePath();
    g.clip();
    // At a seam, two units of plain wall run on under the ledge, so nothing shows between two floors.
    const run = (from: number, to: number) => g.drawImage(pic, 0, from * S - p.y, p.w, 1, x + p.x, y + to * S, p.w, 2 * S);
    if (under && !flip) run(high - 2, high - 2);
    if (over && !flip) run(2, 0);
    if (flip) {
      g.save();
      g.translate(x, 0);
      g.scale(-1, 1);
      g.drawImage(pic, p.x, y + p.y);
      g.restore();
    } else g.drawImage(pic, x + p.x, y + p.y);
    g.globalCompositeOperation = 'multiply';
    for (const s of shades) place(g, kit, pictures, s, x, y);
    g.restore();
    return;
  }
  // What a part leaves out, in the picture's own pixels.
  const cut = (v: number | undefined, from: number, most: number, none: number) => (v === undefined ? none : Math.min(most, Math.max(0, Math.round(v * S) - from)));
  const l = cut(part.left, p.x, p.w, 0);
  const r = cut(part.right, p.x, p.w, p.w);
  const t = cut(part.above, p.y, p.h, 0);
  const b = cut(part.below, p.y, p.h, p.h);
  if (r > l && b > t) g.drawImage(pic, l, t, r - l, b - t, x + p.x + l, y + p.y + t, r - l, b - t);
}

/** Draws parts in short slices, each on the canvas its layer names. */
async function drawParts(kit: TowerKit, pictures: Pictures, parts: Part[], on: (p: Part) => CanvasRenderingContext2D, left: number, top: number): Promise<void> {
  let since = performance.now();
  for (const part of parts) {
    drawPart(on(part), kit, pictures, part, left, top);
    if (performance.now() - since > SLICE_MS) { await breath(); since = performance.now(); }
  }
}

function canvas(w: number, high: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = high;
  return c;
}

const names = (parts: Part[]) => parts.flatMap((p) => [p.piece, ...(p.wall?.shades ?? [])]);

/* ---------- The tower around one floor, for Tower home and the lift ---------- */

export type TowerPicture = {
  strip: Strip;
  /** The width drawn, in units, and the height: with the foot, both reach past the floors. */
  w: number;
  h: number;
  behind: HTMLCanvasElement;
  vines: HTMLCanvasElement;
  bush: HTMLCanvasElement | null;
};

/** The floors in view around floor `n`. The lift to floor `n` shows the same ones. */
export function floorsAround(n: number): { low: number; high: number } {
  return { low: Math.max(1, n - 3), high: n + 4 };
}

let slot: { key: string; picture: Promise<TowerPicture> } | null = null;

/**
 * The tower around floor `floor`, drawn ahead of time and kept until another floor is asked for. In the lift the pole
 * stands further in, so the foot is drawn whole there; everywhere else the lift and Tower home share one picture.
 */
export function prepareTower(floor: number, lift = false): Promise<TowerPicture> {
  const { low, high } = floorsAround(floor);
  const key = `${floor}${low === 1 && lift ? 'lift' : ''}`;
  if (slot?.key === key) return slot.picture;
  const before = slot?.picture;
  const picture = (async () => {
    // One at a time: a floor nobody waits for any more shouldn't be drawn beside the next.
    const old = await before?.catch(() => null);
    if (old && !old.behind.isConnected) for (const c of [old.behind, old.vines, old.bush]) if (c) c.width = c.height = 0;
    const kit = await loadKit();
    const foot = low === 1;
    const strip = towerStrip(kit, low, high, floor, { foot, pole: foot && !lift });
    const w = foot ? FOOT_W : ART_W;
    const tall = strip.height + (foot ? FOOT_H : 0);
    const layers = { behind: canvas(w * kit.scale, tall * kit.scale), vines: canvas(w * kit.scale, tall * kit.scale), bush: null as HTMLCanvasElement | null };
    const bushAt = foot ? piece(kit, 'foot-bush-right') : null;
    if (bushAt) layers.bush = canvas(bushAt.w, bushAt.h);
    const g = { behind: layers.behind.getContext('2d')!, vines: layers.vines.getContext('2d')!, bush: layers.bush?.getContext('2d') };
    const parts = strip.parts.filter((p) => p.layer !== 'bush');
    const pictures = await loadPictures(kit, [...names(parts), ...(foot ? ['foot-bush-right'] : [])]);
    await drawParts(kit, pictures, parts, (p) => g[p.layer]!, -w / 2, 0);
    if (g.bush) g.bush.drawImage(pictures.get('foot-bush-right')!, 0, 0);
    release(pictures);
    return { strip, w, h: tall, ...layers };
  })();
  slot = { key, picture };
  picture.catch(() => { if (slot?.key === key) slot = null; });
  return picture;
}

/** A canvas still on a screen that is leaving stays there; the new screen gets a copy. */
function own(c: HTMLCanvasElement): HTMLCanvasElement {
  if (!c.isConnected) return c;
  const copy = canvas(c.width, c.height);
  copy.getContext('2d')!.drawImage(c, 0, 0);
  return copy;
}

export type TowerLayers = { behind: HTMLElement; vines: HTMLElement; pole: HTMLElement; bush: HTMLElement | null };

/**
 * The picture's layers as elements, placed in a box 220 units wide with the strip's top at its top. `poleX` is the
 * pole's middle in units, and `floor` the floor whose top its drawing starts from.
 */
export function towerLayers(kit: TowerKit, t: TowerPicture, boxH: number, floor: number, poleX = POLE_X): TowerLayers {
  const across = (u: number) => `${(100 * (u + ART_W / 2)) / ART_W}%`;
  const wide = (u: number) => `${(100 * u) / ART_W}%`;
  const down = (u: number) => `${(100 * u) / boxH}%`;
  const layer = (c: HTMLCanvasElement, cls: string, x: number, y: number, w: number, high: number) => {
    const el = c;
    el.className = `tower-layer ${cls}`;
    el.setAttribute('aria-hidden', 'true');
    Object.assign(el.style, { left: across(x), top: down(y), width: wide(w), height: down(high) });
    return el;
  };
  const S = kit.scale;
  const p = piece(kit, 'pole');
  // Three floors to a tile, one stretch for each floor in turn, so the drawing stays with its floor in every view.
  const stretch = (p.h / S) / 3;
  const start = t.strip.tops.get(floor)! - (floor % 3) * stretch;
  const from = start - Math.ceil((start + 400) / (p.h / S)) * (p.h / S);
  const to = t.bush ? t.strip.height + POLE_FOOT : boxH + 900;
  const pole = h('i.tower-layer.tower-pole', { style: `left:${across(poleX - 4 + p.x / S)};width:${wide(p.w / S)};top:${down(from)};height:${down(to - from)};background-image:url(${src(p)})` });
  const b = t.bush ? piece(kit, 'foot-bush-right') : null;
  t.behind = own(t.behind);
  t.vines = own(t.vines);
  if (t.bush) t.bush = own(t.bush);
  return {
    behind: layer(t.behind, 'tower-behind', -t.w / 2, 0, t.w, t.h),
    vines: layer(t.vines, 'tower-vines', -t.w / 2, 0, t.w, t.h),
    pole,
    bush: b ? layer(t.bush!, 'tower-bush', b.x / S, t.strip.height + b.y / S, b.w / S, b.h / S) : null,
  };
}

/* ---------- Single pictures ---------- */

/** A frame inside an element, in percent of it: left, top, width, height. */
export type Frame = [number, number, number, number];
const WHOLE: Frame = [0, 0, 100, 100];

/** Decoded pictures are kept in reach, so a screen that asks again has them at once; of the large ones, the last few. */
const kept = new Map<string, Promise<HTMLImageElement>>();
const LARGE = 1_000_000;
const LARGE_KEPT = 4;

/** Loads and decodes a picture ahead of its screen. */
export function preload(kit: TowerKit, list: string[]): Promise<void> {
  return Promise.all(list.map((name) => {
    const p = piece(kit, name);
    if (!kept.has(name)) {
      const img = new Image();
      img.src = src(p);
      kept.set(name, img.decode().then(() => img).catch((e) => { kept.delete(name); throw e; }));
    }
    const picture = kept.get(name)!;
    const big = [...kept.keys()].filter((n) => kit.pieces[n].w * kit.pieces[n].h > LARGE && !list.includes(n));
    for (const n of big.slice(0, Math.max(0, big.length - LARGE_KEPT))) kept.delete(n);
    return picture;
  })).then(() => undefined);
}

/** The picture `name`, its full size filling `frame` of whatever holds it. `size` is that full size, where the kit doesn't say. */
export function pictureEl(kit: TowerKit, name: string, frame: Frame = WHOLE, size?: [number, number]): HTMLImageElement {
  const p = piece(kit, name);
  const [cw, ch] = size ?? p.canvas ?? [p.w, p.h];
  const [l, t, w, high] = frame;
  const img = h('img.tower-pic', { alt: '', 'aria-hidden': 'true', draggable: 'false', src: src(p) }) as HTMLImageElement;
  // A large picture never holds up a frame; a small one is there with the element it belongs to.
  if (p.w * p.h > 100_000) img.decoding = 'async';
  Object.assign(img.style, { left: `${l + (w * p.x) / cw}%`, top: `${t + (high * p.y) / ch}%`, width: `${(w * p.w) / cw}%`, height: `${(high * p.h) / ch}%` });
  return img;
}

/** The address of a picture, for a CSS tile or an SVG image. */
export const pictureUrl = (kit: TowerKit, name: string) => src(piece(kit, name));

/** Puts pictures into an element once the kit is there, for screens that open before it. */
export function fill(el: HTMLElement, list: { name: string; frame?: Frame }[]): HTMLElement {
  void loadKit().then((kit) => { for (const { name, frame } of list) el.append(pictureEl(kit, name, frame)); }).catch(() => undefined);
  return el;
}

/** The birdcage lift, in its own 200 by 300 box (§6.7). */
export function cageEl(kit: TowerKit, cls: string, testid?: string): HTMLElement {
  const [, , w, high] = kit.refs.cage.viewBox.split(' ').map(Number);
  return h(`div.${cls}`, { 'aria-hidden': 'true', 'data-testid': testid }, pictureEl(kit, 'cage', WHOLE, cageSize(w, high)));
}

/** The cage is drawn at 2.1 pixels a unit, more than any screen shows. */
const cageSize = (w: number, high: number): [number, number] => [w * 2.1, high * 2.1];

/** Shows an element that had to wait for its pictures, gently if it is late. */
export function appear(el: HTMLElement, since: number): void {
  if (motion.reduced || performance.now() - since < 120) return;
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
}

/* ---------- For the art test ---------- */

/** Dev only (see src/dev/hooks.ts): a piece of the tower as the game draws it, at its pictures' own scale. */
export async function towerArtPng(ref: string): Promise<string> {
  if (!__DEV__) return '';
  const kit = await loadKit();
  const S = kit.scale;
  const single = async (size: [number, number], list: [string, number][]) => {
    const pictures = await loadPictures(kit, list.map(([n]) => n));
    const c = canvas(...size);
    for (const [n, y] of list) place(c.getContext('2d')!, kit, pictures, n, 0, y);
    release(pictures);
    return c.toDataURL('image/png');
  };
  if (ref === 'tower-floors-35-41') {
    const { parts } = referenceStrip(kit);
    const pictures = await loadPictures(kit, names(parts));
    const c = canvas(272 * S, 690 * S);
    const g = c.getContext('2d')!;
    const order = [...parts.filter((p) => p.layer === 'behind'), ...parts.filter((p) => p.layer === 'vines')];
    await drawParts(kit, pictures, order, () => g, -136, -10);
    release(pictures);
    return c.toDataURL('image/png');
  }
  if (ref === 'tower-whole') return single(piece(kit, 'whole').canvas!, [['whole', 0]]);
  if (ref === 'birdcage') return single([420, 630], [['cage', 0]]);
  if (ref === 'crossroads-scene') {
    const size = piece(kit, 'crossroads-front').canvas!;
    return single(size, [['crossroads-back', -Math.round((kit.crossroads.skyAbove * size[0]) / 390)], ['crossroads-front', 0]]);
  }
  throw new Error(`no such piece: ${ref}`);
}
