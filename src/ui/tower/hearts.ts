// Hearts (TOWER_SPEC.md §6.8, §9.6): a rose-pink locket with a gold rim when full, a dashed pale outline when empty.
import { TOWER_HEARTS } from '../../content.ts';
import { sfx } from '../audio/audio.ts';
import { h } from '../dom.ts';
import { SOFT, animate, burst, center, fx, motion } from '../fx/motion.ts';
import { rectOf } from '../dom.ts';
import { track } from './ambient.ts';
import { fill, type Frame } from './paint.ts';

/** The drawing's box fills the heart's, and its margins hang out a little. */
const FRAME: Frame = [-3.33, -3.33, 106.67, 106.67];

export function heartEl(full: boolean): HTMLElement {
  return fill(h('i.heart-pic'), [{ name: full ? 'heart-full' : 'heart-empty', frame: FRAME }]);
}

/** A row of three hearts. The last one left pulses gently. */
export function heartsRow(count: number, cls = ''): HTMLElement {
  const row = h(`div.hearts${cls ? `.${cls}` : ''}`, { 'data-testid': 'hearts', 'data-hearts': String(count), 'aria-label': `${count} of ${TOWER_HEARTS} hearts` });
  for (let i = 0; i < TOWER_HEARTS; i++) row.append(h('span.heart', { class: i < count ? 'full' : 'empty' }, heartEl(i < count)));
  pulseLast(row);
  return row;
}

function pulseLast(row: HTMLElement): void {
  const full = row.querySelectorAll<HTMLElement>('.heart.full');
  for (const el of row.querySelectorAll<HTMLElement>('.heart')) for (const a of el.getAnimations()) a.cancel();
  if (full.length !== 1 || motion.reduced) return;
  track(full[0].animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 1600, iterations: Infinity, easing: 'ease-in-out' }));
}

/** The heart at `index` cracks down the middle, its halves part, petals fall, and it settles into the outline. */
export async function crackHeart(row: HTMLElement, index: number): Promise<void> {
  const el = row.querySelectorAll<HTMLElement>('.heart')[index];
  if (!el) return;
  fx('tower.heartLost');
  sfx('heartCrack');
  const done = () => {
    el.className = 'heart empty';
    el.replaceChildren(heartEl(false));
    row.dataset.hearts = String(row.querySelectorAll('.heart.full').length);
    row.setAttribute('aria-label', `${row.dataset.hearts} of ${TOWER_HEARTS} hearts`);
    pulseLast(row);
  };
  if (motion.reduced) { done(); return; }
  const halves = h('span.heart-halves', null,
    h('span.half.l', null, heartEl(true)),
    h('span.half.r', null, heartEl(true)),
  );
  el.replaceChildren(halves);
  const [l, r] = [...halves.children] as HTMLElement[];
  const c = center(rectOf(el));
  burst(c.x, c.y, 8, ['petal'], 40);
  await Promise.all([
    animate(l, [{ transform: 'none', opacity: 1 }, { transform: 'translate(-.25em, .1em) rotate(-14deg)', opacity: 1, offset: 0.5 }, { transform: 'translate(-.3em, .5em) rotate(-20deg)', opacity: 0 }], { ms: 800, ease: SOFT }),
    animate(r, [{ transform: 'none', opacity: 1 }, { transform: 'translate(.25em, .1em) rotate(14deg)', opacity: 1, offset: 0.5 }, { transform: 'translate(.3em, .5em) rotate(20deg)', opacity: 0 }], { ms: 800, ease: SOFT }),
  ]);
  done();
}

/** An empty outline fills with pink from the bottom up, with a gold sparkle. */
export async function refillHeart(row: HTMLElement, index: number): Promise<void> {
  const el = row.querySelectorAll<HTMLElement>('.heart')[index];
  if (!el) return;
  fx('tower.heartBack');
  sfx('heartBack');
  el.className = 'heart full';
  el.replaceChildren(heartEl(true));
  row.dataset.hearts = String(row.querySelectorAll('.heart.full').length);
  row.setAttribute('aria-label', `${row.dataset.hearts} of ${TOWER_HEARTS} hearts`);
  pulseLast(row);
  if (motion.reduced) return;
  const c = center(rectOf(el));
  burst(c.x, c.y, 8, ['gold', 'sparkle'], 36);
  await animate(el, [{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { ms: 800, ease: SOFT });
}
