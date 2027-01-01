// Sable's stall, beside the Tower. Everything is always in stock and priced in petals, which only playing earns.
import {
  DECOR, DECOR_IDS, HEART_PRICE, KEEPSAKE_PRICES, MEDALLIONS, MEDALLION_PRICES, PACKET_INFO, PACKET_PRICES, STALL_LINES, STALL_THANKS, type DecorId,
} from '../../meta/ascent-data.ts';
import { buy, mendHeart, mendState } from '../../meta/ascent.ts';
import { ascentOf } from '../../meta/save.ts';
import { UNLOCKABLES } from '../../content.ts';
import type { MedallionId, Packet } from '../../engine/types.ts';
import { app, persist, show } from '../app.ts';
import { backEl, clothSwatch, icon } from '../art.ts';
import { medalEl, paperSheet, petalsPill, picture, ready } from '../ascent/parts.ts';
import { sfx } from '../audio/audio.ts';
import { clear, h } from '../dom.ts';
import { SOFT, SPRING, animate, fx } from '../fx/motion.ts';
import { heartEl } from '../tower/hearts.ts';
import { ascentMusic, openAscentHome } from './ascent.ts';

/** The stall's picture, and the blank cloth on its counter, in the picture's own units. */
const SCENE = { w: 852, h: 1846, cloth: { l: 62, t: 905, r: 790, b: 1690 } };

type Good = {
  id: string; name: string; price: number; text: string; art: () => HTMLElement;
  /** What the sheet's button does, or why it can't. */
  state: () => { owned: boolean; blocked?: string; label: string; act: () => boolean };
};

/** Fetches and decodes the stall's pictures a few at a time, while she looks at the Tower. */
export async function warmStall(): Promise<void> {
  const names = ['stall', ...Object.keys(PACKET_PRICES).map((id) => `packet-${id}`), ...Object.keys(MEDALLION_PRICES).map((id) => `medal-${id}`), ...DECOR_IDS.map((id) => `decor-${id}`)];
  for (const n of names) await ready(n);
}

export function openStall(): void {
  show(stallScreen(), ascentMusic());
  fx('stall.open');
}

const say = (lines: readonly string[]): string => lines[Math.floor(Math.random() * lines.length)];

export function stallScreen(): HTMLElement {
  const { save } = app;
  const a = ascentOf(save);
  let pill = petalsPill(a.petals, 'stall-petals');
  const bubble = h('p.stall-say', { 'data-testid': 'stall-say' }, say(STALL_LINES));
  const goods = h('div.stall-goods', { 'data-testid': 'stall-goods' });
  const scene = picture('stall', 'stall-scene');

  const toGo = (price: number) => `${price - a.petals} more ${price - a.petals === 1 ? 'petal' : 'petals'} to go.`;
  const buyable = (id: string, price: number, done?: () => void): Good['state'] => () => ({
    owned: a.bought.includes(id),
    blocked: a.petals < price ? toGo(price) : undefined,
    label: 'Buy',
    act: () => { const ok = buy(save, id, price); if (ok) done?.(); return ok; },
  });
  const hang = (id: DecorId) => () => { a.shown = a.shown.includes(id) ? a.shown.filter((d) => d !== id) : [...a.shown, id]; };

  const sections: [string, Good[]][] = [
    ['For the climb', [
      {
        id: 'heart', name: 'A mended heart', price: HEART_PRICE, text: 'Mends one heart on this climb. Once in each climb.', art: () => h('span.stall-heart', null, heartEl(true)),
        state: () => {
          const s = mendState(a);
          const why = { ready: undefined, noClimb: 'Begin a climb first.', full: 'Your hearts are full.', used: 'Already mended once this climb.', petals: toGo(HEART_PRICE) }[s];
          return { owned: false, blocked: why, label: 'Mend it', act: () => mendHeart(save) };
        },
      },
      ...(Object.entries(PACKET_PRICES) as [Packet, number][]).map(([id, price]): Good => ({
        id, name: `${PACKET_INFO[id].name} cards`, price, text: `${PACKET_INFO[id].text} Once bought, Magpies can turn up in any climb.`, art: () => h('span.asc-packet', null, picture(`packet-${id}`)), state: buyable(id, price),
      })),
      ...(Object.entries(MEDALLION_PRICES) as [MedallionId, number][]).map(([id, price]): Good => ({
        id, name: MEDALLIONS[id].name, price, text: `${MEDALLIONS[id].text} Once bought, it can turn up when you choose a medallion.`, art: () => medalEl(id, 'big'), state: buyable(id, price),
      })),
    ]],
    ['For the Tower', DECOR_IDS.map((id): Good => ({
      id, name: DECOR[id].name, price: DECOR[id].price, text: 'Hangs on the Tower. Put it up or take it down whenever you like.', art: () => h('span.stall-decor', null, picture(`decor-${id}`)),
      state: () => {
        const base = buyable(id, DECOR[id].price, hang(id))();
        return base.owned ? { owned: true, label: a.shown.includes(id) ? 'Take it down' : 'Put it up', act: () => { hang(id)(); return true; } } : base;
      },
    }))],
    ['To keep', (Object.entries(KEEPSAKE_PRICES) as [keyof typeof KEEPSAKE_PRICES, number][]).map(([id, price]): Good => {
      const u = UNLOCKABLES.find((x) => x.id === id)!;
      const key = u.type === 'back' ? 'back' : 'cloth';
      return {
        id, name: u.name, price, text: key === 'back' ? 'A card back for any match. It waits in your Collection.' : 'A tablecloth for any match. It waits in your Collection.',
        art: () => (key === 'back' ? backEl(id) : clothSwatch(id)),
        state: () => {
          const base = buyable(id, price)();
          const on = save.equipped[key] === id;
          return base.owned ? { owned: true, blocked: on ? 'In use now.' : undefined, label: 'Use it', act: () => { save.equipped[key] = id; return true; } } : base;
        },
      };
    })],
  ];

  const draw = () => {
    const at = goods.scrollTop;
    clear(goods);
    for (const [title, list] of sections) {
      goods.append(h('h2.stall-head', null, title), h('div.stall-grid', null, list.map((g) => {
        const s = g.state();
        const note = s.owned ? (a.shown.includes(g.id as DecorId) ? 'On the Tower' : 'Yours') : null;
        return h('button.stall-item', { class: `${s.owned ? 'owned' : ''}${s.blocked && !s.owned ? ' far' : ''}`, 'data-testid': `good-${g.id}`, 'data-owned': s.owned ? '1' : '0', onclick: () => look(g) },
          h('span.stall-art', null, g.art()),
          h('b', null, g.name),
          note ? h('small.stall-note', null, note) : h('small.stall-price', { html: `${g.price}${icon('petal')}` }));
      })));
    }
    goods.scrollTop = at;
  };

  /** One thing up close, with its price and what it does. */
  function look(g: Good): void {
    const s = g.state();
    const btn = h('button.btn.primary', {
      'data-testid': 'stall-buy', disabled: !!s.blocked,
      onclick: () => {
        if (!s.act()) return;
        persist();
        if (!s.owned) {
          fx('stall.buy');
          sfx('petal');
          sfx('unlock');
          bubble.textContent = say(STALL_THANKS);
          void animate(bubble, [{ transform: 'scale(.9)' }, { transform: 'scale(1.04)', offset: 0.6 }, { transform: 'none' }], { ms: 300, ease: SPRING });
          const next = petalsPill(a.petals, 'stall-petals');
          pill.replaceWith(next);
          pill = next;
          void animate(pill, [{ transform: 'scale(1)' }, { transform: 'scale(1.15)', offset: 0.4 }, { transform: 'scale(1)' }], { ms: 300, ease: SPRING });
        } else sfx('tap');
        draw();
        void sheet.close();
      },
    }, s.owned ? s.label : h('span', { html: `${s.label} for ${g.price} ${icon('petal')}` }));
    const sheet = paperSheet(g.name, [
      h('div.stall-look', null, g.art()),
      h('p.asc-say', null, g.text),
      s.blocked ? h('p.asc-small', { 'data-testid': 'stall-why' }, s.blocked) : null,
      btn,
    ], { cls: 'stall-sheet' });
  }

  const root = h('div.screen.stall-screen', { 'data-screen': 'stall' },
    scene,
    h('div.tw-top', null,
      h('button.round-btn', { 'aria-label': 'Back to the Tower', 'data-testid': 'stall-back', html: icon('back'), onclick: () => void openAscentHome() }),
      h('h1.tw-title', null, h('span', null, "Sable's stall")),
      pill),
    bubble, goods,
  );
  /** The picture fills the width, showing its counter cloth whole; the goods lie on the cloth. */
  const place = () => {
    const box = root.getBoundingClientRect();
    if (box.width === 0) return;
    const k = Math.max(box.width / SCENE.w, (box.height * 0.9) / SCENE.h);
    const width = SCENE.w * k, height = SCENE.h * k;
    const left = (box.width - width) / 2;
    // A short phone loses a little sky, never the cloth.
    const top = height > box.height ? Math.max(box.height - height, -SCENE.cloth.t * k * 0.28) : 0;
    Object.assign(scene.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
    const { cloth } = SCENE;
    const bottom = Math.min(top + cloth.b * k, box.height - 12);
    Object.assign(goods.style, { left: `${Math.max(10, left + cloth.l * k)}px`, top: `${top + cloth.t * k}px`, width: `${Math.min(box.width - 20, (cloth.r - cloth.l) * k)}px`, height: `${bottom - top - cloth.t * k}px` });
    // The bubble sits in the clear band above the awning.
    bubble.style.top = '';
  };
  draw();
  requestAnimationFrame(() => {
    place();
    window.addEventListener('resize', place);
    app.onLeave = () => window.removeEventListener('resize', place);
    void animate(bubble, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { ms: 320, delay: 250, ease: SOFT, fill: 'backwards' });
  });
  return root;
}
