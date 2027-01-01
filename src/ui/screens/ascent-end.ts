// After a floor of the new Tower: how everyone finished, the petals it earned, the medallion or card she may choose,
// and the end of a climb.
import { BOTS } from '../../content.ts';
import type { MedallionId, Packet } from '../../engine/types.ts';
import { GUARDIANS, MEDALLIONS, MEDALLION_LIMIT, PACKET_INFO } from '../../meta/ascent-data.ts';
import { plantPacket, startAscent, takeMedallion, type AscentEnd, type FloorReport } from '../../meta/ascent.ts';
import type { MatchSummary } from '../../meta/progress.ts';
import { ascentOf, type SavedMatch } from '../../meta/save.ts';
import { app, persist } from '../app.ts';
import { icon, portraitEl } from '../art.ts';
import { infoRow, medalEl, paperSheet, petalsPill, picture, ready } from '../ascent/parts.ts';
import { sfx } from '../audio/audio.ts';
import { h, rectOf } from '../dom.ts';
import { SOFT, SPRING, animate, center, fx, motion } from '../fx/motion.ts';
import { closeAllSheets, invalid, type Sheet } from '../overlays.ts';
import type { Table } from '../table/table.ts';
import { crackHeart, heartsRow, refillHeart } from '../tower/hearts.ts';
import { climbScene, prepareClimb } from '../tower/scenes.ts';
import { goOn, openAscentHome } from './ascent.ts';
import { prepareRunOver, runOver } from './tower-end.ts';

const PLACE = ['1st', '2nd', '3rd', '4th'];

/** The floor's result, over the table. Everything it shows has been saved already. */
export function ascentResult(t: Table, match: SavedMatch, s: MatchSummary): void {
  closeAllSheets();
  const o = s.ascent!;
  fx(o.cleared ? 'ascent.floorWon' : 'ascent.floorLost');
  sfx(o.cleared ? 'victory' : 'defeat');
  const g = o.guardian ? GUARDIANS[o.guardian] : null;
  const header = o.cleared ? (g ? 'Guardian defeated!' : `Floor ${o.floor} cleared!`) : 'Not this time';
  const { players } = match.game;
  const order = s.standings;
  const hearts = heartsRow(o.heartsBefore, 'result');
  const offer = ascentOf(app.save).climb?.offer ?? null;
  const buttons = o.cleared
    ? [h('button.btn.primary.play', { 'data-testid': 'climb', html: offer ? `<span>${offer.kind === 'medallion' ? 'Choose a medallion' : 'Plant a new card'}</span>` : `${icon('play')}<span>Climb</span>`, onclick: () => (offer ? openOffer(() => void climb(o)) : void climb(o)) })]
    : o.end
      ? [h('button.btn.primary', { 'data-testid': 'see-climb', onclick: () => ascentRunOver(o.end!) }, 'See your climb')]
      : [
        h('button.btn.primary', { 'data-testid': 'try-again', onclick: () => void openAscentHome(() => goOn()) }, 'Try again'),
        h('button.btn.secondary', { 'data-testid': 'back-tower', onclick: () => void openAscentHome() }, 'Back to the Tower'),
      ];
  if (o.cleared) void prepareClimb(o.floor, o.floor + 1).catch(() => undefined);
  else void prepareRunOver().catch(() => undefined);
  if (offer) void ready(...offer.ids.map((id) => `${offer.kind === 'medallion' ? 'medal' : 'packet'}-${id}`));

  const before = ascentOf(app.save).petals - o.petals.total - o.planted;
  const counter = petalsPill(before, 'result-petals');
  const list = h('div.asc-places', { 'data-testid': 'places' }, order.map((seat, i) => {
    const bot = seat === 0 ? null : match.lineup[seat - 1];
    const p = players[seat];
    const name = bot === null ? 'You' : bot === o.guardian ? g!.title : BOTS[bot].name;
    return h('div.asc-place', { class: `${seat === 0 ? 'you' : ''}${bot !== null && bot === o.guardian ? ' guardian' : ''}`, 'data-seat': String(seat) },
      h('b', null, PLACE[i]),
      bot ? portraitEl(bot, 'small', i === 0 ? 'happy' : 'neutral') : h('span.asc-you', { html: icon('rose') }),
      h('span.asc-place-name', null, name),
      h('small', null, `${p.completed.length} of 3 phases`),
      h('small.pts', null, `${p.score} pts`),
    );
  }));
  const earned: [string, number][] = [
    ['Phases', o.petals.phases], ['Floor cleared', o.petals.clear], ['First place', o.petals.first], ['Guardian', o.petals.guardian], ["Coral's Ribbon", o.petals.ribbon], ['All cards planted', o.planted],
  ];
  const card = h('div.tw-result-card.asc-result-card', null,
    h('h1.title', { 'data-testid': 'result-header' }, header),
    h('p.sheet-text', { 'data-testid': 'result-sub' }, resultLine(o)),
    g ? h('p.asc-quote', { 'data-testid': 'guardian-says' }, portraitEl(o.guardian!, 'small', o.cleared ? 'sad' : 'happy'), h('q', null, o.cleared ? g.lines.lose : g.lines.win)) : null,
    list,
    hearts,
    o.petals.total + o.planted === 0 ? null : h('div.asc-earned', { 'data-testid': 'earned', 'data-total': String(o.petals.total + o.planted) },
      h('div.asc-earned-list', null, earned.filter(([, n]) => n > 0).map(([label, n]) => h('span', { html: `${label} <b>+${n}</b>${icon('petal')}` }))),
      counter),
    h('div.re-actions.end.tw-actions', null, buttons),
  );
  const screen = h(`div.overlay-screen.tw-result.asc-result.${o.cleared ? 'won' : 'lost'}`, { 'data-testid': 'ascent-result', 'data-screen': 'floor-result' }, h('div.dim'), card);
  t.root.append(screen);
  void animate(card, [{ transform: 'translateY(60px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { ms: 480, ease: SOFT, fill: 'backwards' });
  void (async () => {
    await new Promise((r) => setTimeout(r, motion.reduced ? 0 : 520 * motion.testScale));
    await flyPetals(screen, screen.querySelector('.asc-earned-list') ?? card, counter, before, o.petals.total + o.planted);
    if (o.pillow) { fx('ascent.pillow'); sfx('heartBack'); }
    else if (!o.cleared) await crackHeart(hearts, o.heartsBefore - 1);
    else if (o.heartBack) await refillHeart(hearts, o.heartsBefore);
    t.autoHook?.();
  })();
}

function resultLine(o: FloorReport): string {
  const g = o.guardian ? GUARDIANS[o.guardian] : null;
  if (o.cleared) {
    if (g) return o.heartBack ? 'You won back a heart.' : 'Your hearts are full.';
    return o.place === 1 ? `First place. On to Floor ${o.floor + 1}.` : `${PLACE[o.place - 1]} place is enough. On to Floor ${o.floor + 1}.`;
  }
  if (o.end) return 'That was your last heart.';
  if (o.pillow) return "Pip's Pillow softened the fall. No heart lost.";
  return `You lost a heart. ${o.heartsAfter === 1 ? '1 heart left.' : `${o.heartsAfter} hearts left.`}`;
}

/** Each petal earned flies to the counter, which counts up as they land. */
async function flyPetals(host: HTMLElement, from: Element, counter: HTMLElement, before: number, count: number): Promise<void> {
  const num = counter.querySelector('b')!;
  const land = (n: number) => { num.textContent = String(before + n); counter.dataset.petals = String(before + n); };
  if (count === 0) return;
  fx('ascent.petals');
  if (motion.reduced) { land(count); return; }
  const box = host.getBoundingClientRect();
  const a = center(rectOf(from));
  const b = center(rectOf(counter));
  const flying = Math.min(count, 12);
  await Promise.all(Array.from({ length: flying }, async (_, i) => {
    const petal = h('i.asc-fly-petal', { html: icon('petal'), style: `left:${a.x - box.left}px;top:${a.y - box.top}px` });
    host.append(petal);
    const dx = b.x - a.x, dy = b.y - a.y, side = (i % 2 ? 1 : -1) * (18 + (i % 4) * 9);
    await animate(petal, [
      { transform: 'translate(-50%, -50%) scale(.3) rotate(0deg)', opacity: 0 },
      { transform: `translate(calc(-50% + ${dx * 0.35 + side}px), calc(-50% + ${dy * 0.35 - 40}px)) scale(1.1) rotate(${side * 6}deg)`, opacity: 1, offset: 0.45 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.7) rotate(${side * 10}deg)`, opacity: 1 },
    ], { ms: 620, delay: i * 70, ease: 'ease-in-out' });
    petal.remove();
    sfx('petal');
    land(Math.round(((i + 1) / flying) * count));
  }));
  land(count);
  void animate(counter, [{ transform: 'scale(1)' }, { transform: 'scale(1.18)', offset: 0.4 }, { transform: 'scale(1)' }], { ms: 320, ease: SPRING });
}

async function climb(o: FloorReport): Promise<void> {
  closeAllSheets();
  fx('ascent.climb');
  await climbScene(o.floor, o.floor + 1);
  await openAscentHome(() => goOn());
}

/* ---------- Choosing a medallion or a packet ---------- */

/** The choice she has earned. It waits in the save until she makes it, so closing the app loses nothing. */
export function openOffer(then: () => void): void {
  const climb = ascentOf(app.save).climb;
  const offer = climb?.offer;
  if (!climb || !offer) { then(); return; }
  fx('ascent.offer');
  sfx('unlock');
  let picked: string | null = null;
  let back: MedallionId | null = null;
  let done = false;
  const full = offer.kind === 'medallion' && climb.medallions.length >= MEDALLION_LIMIT;
  const settle = (ok: boolean) => {
    if (!ok || done) return;
    done = true;
    persist();
    void sheet.close().then(then);
  };
  const rows = offer.ids.map((id) => {
    const medal = offer.kind === 'medallion';
    const pic = medal ? medalEl(id as MedallionId, 'big') : h('span.asc-packet', null, picture(`packet-${id}`));
    const info = medal ? MEDALLIONS[id as MedallionId] : PACKET_INFO[id as Packet];
    return h('button.asc-choice', { 'data-testid': `offer-${id}`, 'aria-pressed': 'false', onclick: () => pick(id) },
      infoRow(pic, medal ? info.name : `4 ${PACKET_INFO[id as Packet].plural}`, info.text));
  });
  const give = full ? h('div.asc-give', { 'data-testid': 'give-back' },
    h('p.asc-small', null, 'You carry three. Which one goes back?'),
    h('div.asc-give-row', null, climb.medallions.map((m) => h('button.asc-give-one', { 'data-testid': `back-${m}`, 'aria-pressed': 'false', onclick: () => putBack(m) }, medalEl(m), h('small', null, MEDALLIONS[m].name))))) : null;
  const take = h('button.btn.primary', { 'data-testid': 'offer-take', onclick: () => confirm() }, offer.kind === 'medallion' ? 'Take it' : 'Plant it');
  const sheet: Sheet = paperSheet(offer.kind === 'medallion' ? 'Choose a medallion' : 'Plant a new card', [
    h('p.asc-small', null, offer.kind === 'medallion' ? 'It stays with you until this climb ends.' : 'Four of them join the deck, for everyone, until this climb ends.'),
    h('div.asc-choices', { 'data-testid': 'offer', 'data-kind': offer.kind }, rows),
    give,
    take,
    offer.kind === 'medallion' ? h('button.tw-end', { 'data-testid': 'offer-skip', onclick: () => settle(takeMedallion(app.save, null)) }, 'No thanks') : null,
  ], { dismissable: false, cls: 'asc-offer' });
  const press = (list: Iterable<Element>, on: Element | null) => { for (const e of list) { e.classList.toggle('on', e === on); e.setAttribute('aria-pressed', String(e === on)); } };
  function pick(id: string): void {
    picked = id;
    sfx('select');
    press(rows, rows[offer!.ids.indexOf(id as never)]);
  }
  function putBack(m: MedallionId): void {
    back = m;
    sfx('select');
    const all = [...give!.querySelectorAll('.asc-give-one')];
    press(all, all[climb!.medallions.indexOf(m)]);
  }
  function confirm(): void {
    if (!picked) { invalid(take, offer!.kind === 'medallion' ? 'Tap the one you want first.' : 'Tap the cards you want first.'); return; }
    if (full && !back) { invalid(take, 'Tap the one that goes back.'); return; }
    const ok = offer!.kind === 'medallion' ? takeMedallion(app.save, picked as MedallionId, back ?? undefined) : plantPacket(app.save, picked as Packet);
    if (ok) sfx('medallion');
    settle(ok);
  }
  for (const [i, r] of rows.entries()) void animate(r, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { ms: 300, delay: 160 + i * 90, ease: SPRING, fill: 'backwards' });
}

/* ---------- The end of a climb ---------- */

export function ascentRunOver(end: AscentEnd): void {
  const guardians = end.guardians.length > 0
    ? h('div.asc-end-row', { 'data-testid': 'end-guardians' }, h('small', null, 'Guardians beaten'), h('span', null, end.guardians.map((g) => portraitEl(g, 'small', 'sad')))) : null;
  const medals = end.medallions.length > 0
    ? h('div.asc-end-row', { 'data-testid': 'end-medallions' }, h('small', null, 'Medallions'), h('span', null, end.medallions.map((m) => medalEl(m)))) : null;
  const petals = h('div.asc-end-row', { 'data-testid': 'end-petals' }, h('small', null, 'Petals from this climb'), petalsPill(end.run.petals, 'climb-petals'));
  runOver(end, {
    rows: h('div.asc-end', null, petals, guardians, medals),
    again: () => {
      if (!ascentOf(app.save).climb) startAscent(app.save);
      persist();
      fx('ascent.climbStart');
      void openAscentHome(() => goOn());
    },
    back: () => void openAscentHome(),
  });
}
