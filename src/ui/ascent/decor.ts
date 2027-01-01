// The decorations from Sable's stall, hung on the tower in the new Tower's home.
import type { DecorId } from '../../meta/ascent-data.ts';
import { h } from '../dom.ts';
import { FLOOR_H, floorHeight } from '../tower/art.ts';
import { picture } from './parts.ts';

/** Where each hangs: the floor it's on, counted from the current one, and its box in that floor's percent of the tower. */
const SPOTS: Record<DecorId, { floor: number; left: number; width: number; down: number }> = {
  lanterns: { floor: 0, left: 1, width: 98, down: -0.1 },
  boxes: { floor: 0, left: 33, width: 34, down: 0.62 },
  chimes: { floor: 1, left: 8, width: 13, down: 0.14 },
  pennants: { floor: 1, left: 2, width: 96, down: -0.06 },
  cat: { floor: 0, left: 60, width: 36, down: 0.48 },
  balloon: { floor: 1, left: -27, width: 24, down: -0.15 },
};

/** The screen arrives first, and then each decoration fades in, in a frame of its own, so opening it never stutters. */
const ARRIVED = 450;
export function towerDecor(shown: readonly DecorId[], floor: number, at: { tops: Map<number, number>; height: number }): HTMLElement[] {
  const hooks = shown.flatMap((id) => {
    const spot = SPOTS[id];
    const top = at.tops.get(floor + spot.floor);
    if (top === undefined) return [];
    const y = top + spot.down * (spot.floor === 0 ? floorHeight(floor) : FLOOR_H);
    return [{ id, el: h(`i.asc-decor.d-${id}`, { 'data-testid': `decor-${id}`, style: `left:${spot.left}%;width:${spot.width}%;top:${((y / at.height) * 100).toFixed(2)}%` }) }];
  });
  if (hooks.length > 0) setTimeout(async () => {
    for (const { id, el } of hooks) {
      if (!el.isConnected) return;
      const pic = picture(`decor-${id}`);
      await pic.decode().catch(() => undefined);
      await new Promise(requestAnimationFrame);
      el.append(pic);
    }
  }, ARRIVED);
  return hooks.map(({ el }) => el);
}
