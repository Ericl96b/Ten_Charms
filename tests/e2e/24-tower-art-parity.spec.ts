// The tower art against the approved references in private/ (TOWER_SPEC.md §0.6, §6): each piece is drawn by the game's
// own code, at its pictures' own scale, and compared pixel by pixel. Skipped where private/ isn't on the machine, like
// the spec comparison test. Side-by-side images go to private/qa-screenshots/tower/art.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { expect, openApp, test } from './helpers.ts';

const REF = 'private/art-overhaul/review/stop2/references-set2';
const OUT = 'private/qa-screenshots/tower/art';
/** The same per-channel tolerance the image comparison uses. */
const TOLERANCE = 8;
const MIN_MATCH = 0.995;

test('tower: the tower art matches the approved references', async ({ page }, info) => {
  test.skip(!existsSync(REF), 'private/ is not on this machine');
  const pieces = [['floors 35 to 41', 'tower-floors-35-41'], ['the whole tower', 'tower-whole'], ['the Crossroads', 'crossroads-scene'], ['the birdcage', 'birdcage']] as const;
  mkdirSync(OUT, { recursive: true });
  await openApp(page);
  const flat = (input: Buffer) => sharp(input).flatten({ background: '#FFFFFF' }).png().toBuffer();
  for (const [name, ref] of pieces) {
    const url = await page.evaluate((r) => (window as any).__TC__.towerArtPng(r) as Promise<string>, ref);
    const a = await flat(Buffer.from(url.split(',')[1], 'base64'));
    const b = await flat(readFileSync(`${REF}/${ref}.png`));
    writeFileSync(`${OUT}/${ref}-game-${info.project.name}.png`, a);
    writeFileSync(`${OUT}/${ref}-reference-${info.project.name}.png`, b);
    const [x, y] = await Promise.all([sharp(a).raw().toBuffer({ resolveWithObject: true }), sharp(b).raw().toBuffer({ resolveWithObject: true })]);
    expect(x.info.width).toBe(y.info.width);
    expect(x.info.height).toBe(y.info.height);
    const ch = x.info.channels;
    let close = 0;
    const n = x.data.length / ch;
    for (let i = 0; i < x.data.length; i += ch) {
      if (Math.abs(x.data[i] - y.data[i]) <= TOLERANCE && Math.abs(x.data[i + 1] - y.data[i + 1]) <= TOLERANCE && Math.abs(x.data[i + 2] - y.data[i + 2]) <= TOLERANCE) close++;
    }
    console.log(`[art ${info.project.name}] ${name}: ${((100 * close) / n).toFixed(2)}% of pixels match`);
    expect(close / n, name).toBeGreaterThanOrEqual(MIN_MATCH);
  }
});
