// Mermaid Cove's moving water, drawn on a canvas laid over the painted map (public/art/cove/map.webp): the two falls,
// their foam, the ripples from under the bridges, and small waves drifting down the cove. Map 3's screen will use it.
// Everything is in the painting's own pixels. The right side mirrors the left.
type Point = [number, number];
const W = 853;
const H = 1844;
// Its own fixed dice: every visit shows the same water.
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const range = (a: number, b: number) => a + rnd() * (b - a);

const mirror = (pts: Point[]): Point[] => pts.map(([x, y]) => [W - x, y] as Point).reverse();
const half: Point[] = [[427,802],[388,770],[340,752],[300,728],[262,720],[222,734],[196,762],[190,784],[198,830],[178,884],[112,908],[124,938],[214,968],[214,1016],[214,1100],[232,1150],[290,1206],[336,1246],[384,1294],[427,1342]];
const shape = (pts: Point[]) => { const p = new Path2D(); pts.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y)); p.closePath(); return p; };
const cove = shape([...half, ...mirror(half.slice(1, -1))]);
const fallPts: Point[] = [[117,432],[136,432],[152,446],[160,480],[166,640],[130,640],[130,520],[126,460]];
const falls = [shape(fallPts), shape(mirror(fallPts))];

// Falling water: tapered white and pale blue strokes, speeding up a little on the way down.
const streaks = Array.from({ length: 30 }, (_, i) => ({ side: i % 2, u: range(.06, .94), t: rnd(), v: range(.42, .7), len: range(26, 64), w: range(1.4, 3.6), c: rnd() < .68 ? '255,255,255' : '142,205,216' }));
const fallAt = (u: number, k: number): Point => { const x0 = 120 + 26 * u, x1 = 131 + 34 * u; return [x0 + (x1 - x0) * Math.min(1, k * 2.2), 430 + 212 * k]; };
// Foam where each fall lands.
const foam = Array.from({ length: 34 }, (_, i) => ({ side: i % 2, t: rnd(), v: range(.5, .95), x: range(-34, 34), up: range(6, 26), r: range(3, 8) }));
// Rings that leave each arch and widen into the cove, broken into pencil-like pieces.
const rings = Array.from({ length: 12 }, (_, i) => ({ side: i % 2, t: (i >> 1) / 6, bits: Array.from({ length: 3 }, (_, j) => ({ a: .08 + j * .3 + range(0, .06), l: range(.17, .25), w: range(2.4, 4), o: range(-5, 5) })) }));
// Short marks carried along by the current.
const drift = Array.from({ length: 26 }, (_, i) => ({ side: i % 2, t: rnd(), v: range(.07, .12), u: range(-1, 1), l: range(16, 34) }));
// Glints.
const glints = Array.from({ length: 11 }, () => ({ x: range(240, 610), y: range(840, 1210), t: rnd() * 6, p: range(2.6, 4.6), s: range(5, 10) }));

const flip = (g: CanvasRenderingContext2D, side: number) => { if (side) { g.translate(W, 0); g.scale(-1, 1); } };
/** Draws the water as it looks `s` seconds in. The same moment always draws the same picture. */
export function drawCoveWater(cv: HTMLCanvasElement, s: number): void {
  const g = cv.getContext('2d')!;
  g.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
  g.clearRect(0, 0, W, H); g.lineCap = 'round'; g.lineJoin = 'round';

  for (const f of streaks) {
    const k = (f.t + s * f.v) % 1, e = k * (.55 + .45 * k), [x, y] = fallAt(f.u, e), [x2, y2] = fallAt(f.u, Math.min(1, e + f.len / 212));
    g.save(); g.clip(falls[f.side]); flip(g, f.side);
    g.strokeStyle = `rgba(${f.c},${.85 * Math.min(1, k * 6, (1 - k) * 5)})`; g.lineWidth = f.w;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke(); g.restore();
  }
  for (const f of foam) {
    const k = (f.t + s * f.v) % 1;
    g.save(); flip(g, f.side); g.fillStyle = `rgba(255,255,255,${.8 * Math.sin(Math.PI * k)})`;
    g.beginPath(); g.arc(149 + f.x * (.5 + .7 * k), 654 - f.up * Math.sin(Math.PI * k), f.r * (.6 + .6 * k), 0, 7); g.fill(); g.restore();
  }

  g.save(); g.clip(cove);
  for (const r of rings) {
    const k = (r.t + s * .075) % 1, rad = 26 + 300 * k, a = .85 * Math.min(1, k * 7) * Math.pow(1 - k, 1.25);
    g.save(); flip(g, r.side); g.translate(262, 742);
    for (const b of r.bits) {
      g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = b.w;
      g.beginPath(); g.ellipse(0, 0, rad + b.o, (rad + b.o) * .82, 0, Math.PI * b.a, Math.PI * (b.a + b.l)); g.stroke();
    }
    g.restore();
  }
  for (const d of drift) {
    const k = (d.t + s * d.v) % 1, a = .75 * Math.sin(Math.PI * k), spread = 34 + 90 * k;
    const x = 262 + 130 * k + d.u * spread, y = 770 + 380 * k + 3 * Math.sin(s * 1.6 + d.t * 9), l = d.l * (.7 + .5 * k);
    // A wavelet: one shallow curve, thick in the middle and fine at both ends.
    g.save(); flip(g, d.side); g.fillStyle = `rgba(255,255,255,${a})`;
    g.beginPath(); g.moveTo(x - l, y); g.quadraticCurveTo(x, y + l * .42, x + l, y); g.quadraticCurveTo(x, y + l * .24, x - l, y); g.fill(); g.restore();
  }
  for (const q of glints) {
    const a = Math.max(0, Math.sin((s + q.t) / q.p * 2 * Math.PI)) ** 3, z = q.s * a;
    if (a < .02) continue;
    g.fillStyle = `rgba(255,255,255,${.95 * a})`; g.beginPath();
    for (let i = 0; i < 8; i++) { const r = i % 2 ? z * .24 : z, t = i * Math.PI / 4; g.lineTo(q.x + r * Math.cos(t), q.y + r * Math.sin(t)); }
    g.closePath(); g.fill();
  }
  g.restore();
}
