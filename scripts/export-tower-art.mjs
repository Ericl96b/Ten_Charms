// Exports the Tower's finished pictures as the game's own files: public/art/ with kit.json and WebP pictures in tower/,
// sky/ and scenes/. Run by hand when a drawing changes; the build only copies the result.
//
//   node scripts/export-tower-art.mjs <input folder>
//
// The input folder holds pieces.json and one lossless PNG for each picture. pieces.json has:
//   scale    pixels in the shipped tower pictures for one unit of the tower (which is 200 units wide)
//   layout   copied into kit.json: walls, vines, window heights, reference floors
//   pieces   { name, folder, size, quality, origin } for each picture: its size in shipped pixels, the WebP quality (null
//            for near-lossless), and where its corner lies from the piece's own 0, 0. `clip`, `glass` and `boxes` are in
//            units; `canvas: true` keeps the full size in kit.json, for a picture that loses its empty edges.
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const input = process.argv[2];
if (!input) { console.error('Usage: node scripts/export-tower-art.mjs <input folder>'); process.exit(2); }
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'art');
const { scale, layout, pieces } = JSON.parse(readFileSync(join(input, 'pieces.json'), 'utf8'));

/** A box in units, as pixels of the trimmed picture and inside it. */
function inPicture([x, y, w, h], p) {
  const l = Math.max(0, Math.ceil(x * scale) - p.x);
  const t = Math.max(0, Math.ceil(y * scale) - p.y);
  return [l, t, Math.min(p.w, Math.floor((x + w) * scale) - p.x) - l, Math.min(p.h, Math.floor((y + h) * scale) - p.y) - t];
}

/** Shrinks a picture to its shipped size, cuts off its empty rows and columns, and encodes it. */
async function ship(piece) {
  const file = `${piece.folder}/${piece.name}.webp`;
  const target = join(out, file);
  const [width, height] = piece.size;
  const source = sharp(join(input, `${piece.name}.png`));
  if (piece.quality === null) {
    // Pale strokes on white, which ordinary compression rubs out.
    const { width: w, height: h } = await source.resize(width).webp({ nearLossless: true, quality: 20, effort: 6 }).toFile(target);
    return [piece.name, { file, x: 0, y: 0, w, h }];
  }
  const { data } = await source.ensureAlpha().resize(width, height, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer({ resolveWithObject: true });
  let left = width, top = height, right = -1, bottom = -1, solid = true;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * 4 + 3];
      if (a < 255) solid = false;
      if (a > 2) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
    }
  }
  if (right < 0) throw new Error(`${piece.name} is empty`);
  const w = right - left + 1;
  const h = bottom - top + 1;
  let picture = sharp(data, { raw: { width, height, channels: 4 } }).extract({ left, top, width: w, height: h });
  if (solid) picture = picture.removeAlpha();
  await picture.webp({ quality: piece.quality, alphaQuality: 100, smartSubsample: true, effort: 6 }).toFile(target);
  const p = { file, x: left + piece.origin[0], y: top + piece.origin[1], w, h };
  if (piece.canvas && (w !== width || h !== height)) p.canvas = [width, height];
  if (piece.clip) p.clip = piece.clip;
  if (piece.glass) p.glass = inPicture(piece.glass, p);
  if (piece.boxes) p.boxes = Object.fromEntries(Object.entries(piece.boxes).map(([k, v]) => [k, Array.isArray(v[0]) ? v.map((b) => inPicture(b, p)) : inPicture(v, p)]));
  return [piece.name, p];
}

rmSync(out, { recursive: true, force: true });
for (const folder of new Set(pieces.map((p) => p.folder))) mkdirSync(join(out, folder), { recursive: true });
const done = [];
const queue = [...pieces];
await Promise.all(Array.from({ length: 6 }, async () => { for (let p = queue.shift(); p; p = queue.shift()) done.push(await ship(p)); }));
done.sort(([a], [b]) => (a < b ? -1 : 1));
if (new Set(done.map(([name]) => name)).size !== done.length) throw new Error('Two pictures have one name');
writeFileSync(join(out, 'kit.json'), JSON.stringify({ scale, ...layout, pieces: Object.fromEntries(done) }));
const total = ['kit.json', ...done.map(([, p]) => p.file)].reduce((n, f) => n + statSync(join(out, f)).size, 0);
console.log(`${done.length} pictures and kit.json: ${total} bytes (${(total / 1048576).toFixed(2)} MB)`);
