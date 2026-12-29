// The tower art (TOWER_SPEC.md §6): every floor's look comes from its number; climbed, current and ahead floors and
// Guardian floors look as the spec says.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, test } from 'node:test';
import sharp from 'sharp';
import { UNLOCKABLES } from '../../src/content.ts';
import { WINDOW_DESIGNS, floorLook, floorState, referenceStrip, towerStrip, windowDesign, wholeTower, type TowerKit } from '../../src/ui/tower/art.ts';

const DIR = 'public/art';
const kit = JSON.parse(readFileSync(`${DIR}/kit.json`, 'utf8')) as TowerKit;
type Box = [left: number, top: number, width: number, height: number]; // in the picture's own pixels
/** Average color, and the share of gold and of lavender pixels, in a shipped picture or a box of it. */
async function colors(piece: string, box?: Box) {
  let s = sharp(`${DIR}/${kit.pieces[piece].file}`).ensureAlpha();
  if (box) s = s.extract({ left: box[0], top: box[1], width: box[2], height: box[3] });
  const d = await s.raw().toBuffer();
  let n = 0, r = 0, g = 0, b = 0, gold = 0, lavender = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] <= 200) continue;
    n++; r += d[i]; g += d[i + 1]; b += d[i + 2];
    if (d[i] > 150 && d[i] - d[i + 2] > 60 && d[i + 1] - d[i + 2] > 25) gold++;
    if (d[i + 2] - d[i + 1] > 15 && d[i + 2] >= d[i]) lavender++;
  }
  assert.ok(n > 0, `${piece} has something in it`);
  return { r: r / n, g: g / n, b: b / n, gold: gold / n, lavender: lavender / n };
}

test('every picture in the kit is on disk, and no other but the rewards, the Cove and the win screen', () => {
  const of = (type: string, dir: string) => UNLOCKABLES.filter((u) => u.type === type).map((u) => `${dir}/${u.id}.webp`);
  const listed = [
    ...Object.values(kit.pieces).map((p) => p.file), ...of('back', 'backs'), ...of('cloth', 'cloths'), 'cove/map.webp', 'win/rose.webp', 'win/scene.webp',
  ].sort();
  const there = readdirSync(DIR, { recursive: true, encoding: 'utf8' }).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.webp')).sort();
  assert.deepEqual(there, listed);
});

describe('window designs', () => {
  test('neighbouring ordinary floors never share a design, up to floor 10,000', () => {
    for (let n = 1; n < 10000; n++) {
      if (n % 10 === 0 || (n + 1) % 10 === 0) continue;
      assert.notEqual(windowDesign(n), windowDesign(n + 1), `floors ${n} and ${n + 1}`);
    }
  });

  test('floor N looks the same every time, in every climb', () => {
    for (const n of [1, 9, 37, 41, 143, 999]) assert.deepEqual(floorLook(n, kit), floorLook(n, kit));
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(windowDesign), [1, 2, 3, 4, 5, 6, 7].map(windowDesign));
  });

  test('all six designs are used, about equally', () => {
    const count = new Map<string, number>();
    for (let n = 1; n <= 6000; n++) count.set(windowDesign(n), (count.get(windowDesign(n)) ?? 0) + 1);
    assert.deepEqual([...count.keys()].sort(), [...WINDOW_DESIGNS].sort());
    for (const c of count.values()) assert.ok(c > 900 && c < 1100);
  });

  test('every design has a lit and a dark version in the kit', async () => {
    for (const d of WINDOW_DESIGNS) {
      const lit = await colors(`window-${d}-lit`, kit.pieces[`window-${d}-lit`].glass);
      const dark = await colors(`window-${d}-dark`, kit.pieces[`window-${d}-dark`].glass);
      assert.ok(lit.gold > 0.15 && lit.g > lit.b + 10, `${d} lit has warm glass`);
      assert.ok(dark.b > dark.g + 15 && dark.b > dark.r - 30, `${d} dark has cool curtains or glass`);
      assert.ok(dark.gold < 0.01, `${d} dark has no warm glass`);
    }
  });
});

describe('floor states', () => {
  test('climbed floors are lit, the current floor is lit, floors ahead are lavender with closed curtains', () => {
    assert.deepEqual([35, 36, 37, 38].map((n) => floorState(n, 37)), ['climbed', 'climbed', 'current', 'ahead']);
    for (const n of [31, 32, 33, 34, 36, 37, 38, 39, 41, 42]) {
      const windows = towerStrip(kit, n, n, 37).parts.filter((p) => p.piece.startsWith('window-')).map((p) => p.piece);
      assert.deepEqual(windows, [`window-${windowDesign(n)}-${n > 37 ? 'dark' : 'lit'}`], `floor ${n}`);
    }
  });

  test('a Guardian floor has the lavender stone, gold-trimmed ledges, the crowned door and the banners', async () => {
    const names = towerStrip(kit, 40, 40, 37).parts.map((p) => p.piece);
    const ledge = names.find((p) => p.startsWith('ledge-lav.'));
    const trim = names.find((p) => p.startsWith('ledge-gold.'));
    assert.ok(names.includes('band-guardian'), 'lavender stone');
    assert.ok((await colors('band-guardian')).lavender > 0.8, 'lavender stone');
    assert.ok(names.includes('guardian-door'), 'the door, crown and banners');
    const door = kit.pieces['guardian-door'].boxes!;
    assert.ok((await colors('guardian-door', door.crown)).gold > 0.4, 'gold crown');
    assert.ok((await colors('guardian-door', door.door)).gold > 0.08, 'gold on the door');
    for (const banner of door.banners) assert.ok((await colors('guardian-door', banner)).lavender > 0.5, 'lavender banner');
    for (const rose of door.roses) assert.ok((await colors('guardian-door', rose)).lavender > 0.5, 'lavender rose');
    assert.ok(ledge && (await colors(ledge)).lavender > 0.6, 'lavender ledge');
    assert.ok(trim && (await colors(trim)).gold > 0.5, 'gold-trimmed ledge');
    assert.ok(!names.some((p) => p.startsWith('window-')), 'no ordinary window');
  });

  test('the strip is deterministic: the same floors draw the same art', () => {
    assert.deepEqual(towerStrip(kit, 30, 38, 34), towerStrip(kit, 30, 38, 34));
    assert.deepEqual(wholeTower(kit), wholeTower(kit));
    const looks = Array.from({ length: 1000 }, (_, i) => floorLook(i + 1, kit));
    assert.equal(createHash('sha256').update(JSON.stringify(looks)).digest('hex'),
      'ba0c72432e5bbd63039d53f3d4f02a0bd879848c5a5f11ba44854633cc9b18c8');
  });

  test('the reference floors 35 to 41 are drawn from the reference pieces', () => {
    const strip = referenceStrip(kit);
    assert.equal(strip.height, 6 * 92 + 118);
    assert.deepEqual([...strip.tops.entries()], [[41, 0], [40, 92], [39, 210], [38, 302], [37, 394], [36, 486], [35, 578]]);
    for (const [floor, ref] of Object.entries(kit.refs.floors35to41)) {
      const names = strip.parts.filter((p) => p.floor === Number(floor)).map((p) => p.piece);
      assert.ok(names.includes(ref.band === null ? 'band-guardian' : `band-${String(ref.band).padStart(2, '0')}`), `floor ${floor} wall`);
      assert.deepEqual(names.filter((p) => p.startsWith('window-')), ref.window ? [`window-${ref.window.design}-${ref.window.state}`] : [], `floor ${floor} window`);
      const vines = new Set(names.filter((p) => p.startsWith('vine-')).map((p) => p.slice(0, 7)));
      assert.deepEqual([...vines], ref.decor === null ? [] : [`vine-${String(ref.decor).padStart(2, '0')}`], `floor ${floor} vine`);
    }
  });
});
