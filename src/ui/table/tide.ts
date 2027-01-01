// The Tide at the table: the shell meter, the water over the discards, and the Current's cards changing hands.
import { cardLabel } from '../../engine/cards.ts';
import type { GameEvent } from '../../engine/types.ts';
import { BOTS } from '../../content.ts';
import { sfx } from '../audio/audio.ts';
import { h, rectOf } from '../dom.ts';
import { SPRING, animate, fx, pause } from '../fx/motion.ts';
import { noteToast, tooltip } from '../overlays.ts';
import { flyCard, type Table } from './table.ts';

/** Two waves side by side, so sliding by one of them loops without a seam. */
const SURF = '<svg viewBox="0 0 160 12" preserveAspectRatio="none" aria-hidden="true"><path d="M0 8q10-8 20 0t20 0 20 0 20 0 20 0 20 0 20 0 20 0V12H0Z" fill="#9FDCE0"/><path d="M0 8q10-8 20 0t20 0 20 0 20 0 20 0 20 0 20 0 20 0" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></svg>';

export function tideMeter(t: Table): HTMLElement {
  const meter: HTMLElement = h('button.tide-meter', {
    'data-testid': 'tide-meter',
    onclick: () => {
      const { high, left } = t.game.tide!;
      tooltip(meter, `${high ? 'High tide: the discards are under water.' : 'Low tide: draw either of the top two discards.'} It turns in ${left} ${left === 1 ? 'turn' : 'turns'}.`);
    },
  },
    h('span.tide-shell', null, h('i.tide-fill', { html: SURF }), h('b.tide-left')),
    h('span.tide-name'),
  );
  return meter;
}

export function tideWater(): HTMLElement {
  return h('div.tide-water', { 'aria-hidden': 'true' }, h('div.tide-swell', { html: SURF }));
}

/** Shows the tide as it stands. Called as events play out, so the water never runs ahead of the story. */
export function showTide(t: Table): void {
  const tide = t.game.tide;
  if (!tide || !t.tideEl) return;
  t.root.classList.toggle('high-tide', tide.high);
  t.tideEl.querySelector('.tide-left')!.textContent = String(tide.left);
  t.tideEl.querySelector('.tide-name')!.textContent = tide.high ? 'High tide' : 'Low tide';
  t.tideEl.setAttribute('aria-label', `${tide.high ? 'High' : 'Low'} tide, turns in ${tide.left} turns`);
}

export async function tideMoment(t: Table, high: boolean): Promise<void> {
  fx(high ? 'tide.in' : 'tide.out');
  sfx('fogLift', { quiet: 0.7 });
  showTide(t);
  const banner = h('div.banner.tide-banner', { 'data-testid': 'tide-banner', style: `top:${rectOf(t.clothEl).top - rectOf(t.fxEl).top + t.rem * 13}px` }, high ? 'The tide comes in' : 'The tide goes out');
  t.fxEl.append(banner);
  await animate(banner, [{ transform: 'translate(-50%, 1rem)', opacity: 0 }, { transform: 'translate(-50%, 0)', opacity: 1 }], { ms: 300, ease: SPRING });
  if (high) t.match.lineup.forEach((_, i) => t.say(i + 1, 'tideIn'));
  await pause(750);
  await animate(banner, [{ opacity: 1 }, { opacity: 0 }], { ms: 200 });
  banner.remove();
}

/** Every card moves one seat along at once: the Current, or a Parting Gift. Only her own two are shown face up. */
export async function currentMoment(t: Table, e: Extract<GameEvent, { type: 'passed' }>): Promise<void> {
  fx(e.gift ? 'twist.gift' : 'tide.current');
  sfx('takeDiscard');
  const received = e.moves.find((m) => m.to === 0)!;
  const pile = rectOf(t.drawEl);
  const atChip = (seat: number) => {
    const c = rectOf(t.chips[seat]);
    return { left: c.left + c.width / 2 - pile.width / 4, top: c.top + c.height / 2 - pile.height / 4, width: pile.width / 2, height: pile.height / 2 };
  };
  t.selected = [];
  t.renderHand();
  const mine = t.handEls.get(received.card.id);
  mine?.classList.add('incoming');
  await Promise.all(e.moves.map((m) => {
    const hers = m.from === 0 || m.to === 0;
    const from = m.from === 0 ? t.lastFrom.get(m.card.id) ?? rectOf(t.handEl) : atChip(m.from);
    return flyCard(t, hers ? m.card : null, from, m.to === 0 ? t.handSpotRect(m.card.id) : atChip(m.to), false, 520, 0, true);
  }));
  if (mine) { mine.classList.remove('incoming'); t.squash(mine); }
  noteToast(`${BOTS[t.match.lineup[received.from - 1]].name} passed you: ${cardLabel(received.card)}`);
}

