// What the new Tower adds to the table: the stall, this round's flower, the Guardians' tricks, the medallion tray, and
// the moments when the new cards and rules happen. A match without them builds none of this.
import { MAGPIE_REACH, magpieChoices, medallionReady, nextSeat, openStall } from '../../engine/game.ts';
import { swapsFor } from '../../engine/phases.ts';
import type { ActiveMedallion, Card, GameEvent, HistoryEntry, LaidGroup, MedallionId, Packet, Suit } from '../../engine/types.ts';
import { GUARDIANS, MEDALLIONS, PACKET_INFO, RULE_SETS, type RuleSetId } from '../../meta/ascent-data.ts';
import { BOTS } from '../../content.ts';
import { PACKET_ICON, RULE_ICON, TRICK_ICON, infoRow, medalEl, paperSheet, picture, teachOnce } from '../ascent/parts.ts';
import { cardEl, icon, portraitEl, setBlooming, suitSvg } from '../art.ts';
import { sfx } from '../audio/audio.ts';
import { clear, h, rectOf } from '../dom.ts';
import { SPRING, animate, burst, center, fx, pause } from '../fx/motion.ts';
import { closeAllSheets, invalid, tooltip, type Sheet } from '../overlays.ts';
import { ascentGuardian } from '../screens/journey.ts';
import { flyCard, type Table } from './table.ts';

type Box = { left: number; top: number; width: number; height: number };
const SUIT_NAME: Record<Suit, string> = { rose: 'Rose', moss: 'Moss', moonstone: 'Moonstone', honey: 'Honey' };
const nameOf = (t: Table, seat: number) => (seat === 0 ? 'You' : BOTS[t.match.lineup[seat - 1]].name);
const ACTIVE: readonly MedallionId[] = ['carrot', 'spectacles', 'shell', 'lily'];

/** Everything this table shows beyond the classic one, built once when it opens. */
export class Twists {
  readonly t: Table;
  /** The stall's card places. */
  stall: HTMLElement[] = [];
  tray: HTMLElement | null = null;
  flower: HTMLElement | null = null;
  trick: HTMLElement | null = null;
  arrow: HTMLElement | null = null;
  lilySheet: Sheet | null = null;

  constructor(t: Table) { this.t = t; }

  get rules() { return this.t.game.rules ?? {}; }
  get on(): boolean { return this.t.match.mode.kind === 'ascent'; }
  get ruleSet(): RuleSetId | null {
    const r = this.rules;
    return r.swap ? 'swap' : r.flower ? 'flower' : r.market ? 'market' : r.gift ? 'gift' : null;
  }

  /** Classes the table's styles need. */
  classes(): string {
    const r = this.rules;
    return [this.on ? 'ascent' : '', r.market ? 'market' : '', r.openBook ? 'open-book' : '', this.t.match.lineup.length > 2 ? 'trio' : '', r.veil ? 'veil' : '', r.flower || r.veil || r.prize ? 'has-tokens' : ''].filter(Boolean).join(' ');
  }

  /* ---------- Building ---------- */

  /** The button that holds her medallions and says what's different at this table. */
  trayButton(): HTMLElement | null {
    if (!this.on) return null;
    const ids = this.rules.medallions ?? [];
    this.tray = h('button.tray-btn', { 'data-testid': 'tray', 'aria-label': ids.length > 0 ? 'Your medallions, and the rules here' : 'The rules here', onclick: () => this.openTray() },
      ids.length > 0 ? ids.map((m) => medalEl(m)) : h('span.tray-rule', { html: icon(this.ruleSet ? RULE_ICON[this.ruleSet] : 'flower') }));
    return this.tray;
  }

  /** What stands either side of the piles, in place of the teacup and the candle. */
  tokens(): { left: HTMLElement | null; right: HTMLElement | null } {
    const r = this.rules;
    if (r.veil) this.trick = h('button.token.veil', { 'data-testid': 'veil', onclick: () => tooltip(this.trick, `Moths are on ${SUIT_NAME[this.t.game.veilSuit!]}. Those cards can't be taken this round.`) });
    if (r.prize) this.trick = h('button.token.prize', { 'data-testid': 'prize', onclick: () => tooltip(this.trick, this.t.game.prize ? 'The first to lay down this round starts the next one with this Wild.' : 'This round’s Prize Wild has been won.') });
    if (r.flower) this.flower = h('button.token.flower-tag', { 'data-testid': 'flower-tag', onclick: () => tooltip(this.flower, `${this.t.game.flowerNum}s are also wild this round.`) });
    return { left: this.trick, right: this.flower };
  }

  /** The Market Stall's three cards. */
  stallEls(): HTMLElement | null {
    if (!this.rules.market) return null;
    this.stall = [0, 1, 2].map((i) => h('button.pile.stall-card', { 'data-testid': `stall-${i}`, 'data-slot': String(i) }));
    return h('div.pile-wrap.stall', { 'data-testid': 'stall' }, h('div.stall-row', null, this.stall), h('span.pile-label', null, 'Market stall'));
  }

  /** Which way play goes, once a Reverse is in the deck. */
  arrowEl(): HTMLElement | null {
    if (!this.rules.packets?.includes('reverse')) return null;
    this.arrow = h('button.dir-arrow', { 'data-testid': 'direction', html: icon('turn'), onclick: () => tooltip(this.arrow, `${nameOf(this.t, nextSeat(this.t.game, 0))} plays after you.`) });
    return this.arrow;
  }

  /* ---------- Keeping it current ---------- */

  /** Cards drawn from here on wear this round's petal. */
  setRound(): void {
    setBlooming(this.t.game.flowerNum);
  }

  render(): void {
    const { t, rules: r } = this;
    const g = t.game;
    if (!this.on) return;
    if (this.flower && this.flower.dataset.num !== String(g.flowerNum)) {
      this.flower.dataset.num = String(g.flowerNum);
      this.flower.innerHTML = `${icon('flower')}<b>${g.flowerNum}</b>`;
      this.flower.setAttribute('aria-label', `Flower of the round: ${g.flowerNum}`);
    }
    if (r.veil && this.trick && this.trick.dataset.suit !== g.veilSuit) {
      this.trick.dataset.suit = g.veilSuit!;
      this.trick.innerHTML = `${icon('moth')}<i class="s-${g.veilSuit}">${suitSvg(g.veilSuit!)}</i><small>${SUIT_NAME[g.veilSuit!]}</small>`;
      this.trick.setAttribute('aria-label', `Moth Veil on ${SUIT_NAME[g.veilSuit!]}`);
    }
    if (r.prize && this.trick) {
      const winner = g.players.findIndex((p) => p.prizeWild);
      const key = g.prize ? 'up' : `won${winner}`;
      if (this.trick.dataset.key !== key) {
        this.trick.dataset.key = key;
        clear(this.trick);
        if (g.prize) this.trick.append(cardEl(g.prize, true));
        else this.trick.append(winner > 0 ? portraitEl(t.match.lineup[winner - 1], 'small', 'happy') : h('span.token-you', null, 'You'));
        this.trick.append(h('small', null, g.prize ? 'Prize' : 'Won'));
        this.trick.setAttribute('aria-label', g.prize ? 'The Prize Wild' : `${nameOf(t, winner)} won the Prize Wild`);
      }
    }
    if (this.arrow) {
      this.arrow.classList.toggle('back', g.dir === -1);
      this.arrow.setAttribute('aria-label', `Play goes ${g.dir === -1 ? 'to the right' : 'to the left'}. ${nameOf(t, nextSeat(g, 0))} plays after you.`);
    }
    if (r.awakeSeat !== undefined) {
      const chip = t.chips[r.awakeSeat];
      let dots = chip.querySelector<HTMLElement>('.cocoa-dots');
      if (!dots) chip.append(dots = h('span.cocoa-dots', { 'data-testid': 'cocoa-dots' }, h('i'), h('i'), h('i')));
      // The dots fill as the double turn comes nearer: the third is the turn it happens on.
      const lit = g.extraTurn ? 3 : 4 - (g.cocoa ?? 3);
      dots.dataset.lit = String(lit);
      dots.setAttribute('aria-label', g.extraTurn ? 'Double turn' : `Double turn in ${g.cocoa}`);
      dots.querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i < lit));
    }
    if (g.openIds) this.renderOpen();
    this.renderTray();
  }

  /** The stall, the moths, and the card the Spectacles showed. Kept in step with the piles. */
  renderPiles(): void {
    this.renderStall();
    this.markVeiled();
    const g = this.t.game;
    const shown = g.peeked !== undefined && g.drawPile[0]?.id === g.peeked && this.t.myTurn ? g.drawPile[0] : null;
    const old = this.t.drawEl.querySelector<HTMLElement>('.peek');
    if (old && old.dataset.id === String(shown?.id)) return;
    old?.remove();
    if (shown) this.t.drawEl.append(h('span.peek', { 'data-testid': 'peek', 'data-id': String(shown.id) }, cardEl(shown), h('i.eye-mark', { html: icon('eye') })));
  }

  /** The two cards each player was dealt face up, beside their portrait for as long as they keep them. */
  private renderOpen(): void {
    const { t } = this;
    t.game.players.forEach((p, seat) => {
      const cards = p.hand.filter((c) => t.game.openIds![seat]?.includes(c.id));
      if (seat === 0) {
        for (const [id, el] of t.handEls) {
          const open = cards.some((c) => c.id === id);
          const mark = el.querySelector('.eye-mark');
          if (open && !mark) el.append(h('i.eye-mark', { html: icon('eye'), 'aria-hidden': 'true' }));
          else if (!open) mark?.remove();
        }
        return;
      }
      const chip = t.chips[seat];
      let box = chip.querySelector<HTMLElement>('.open-cards');
      if (!box) chip.append(box = h('span.open-cards', { 'data-testid': `open-${seat}` }));
      const key = cards.map((c) => `${c.id}:${c.kind === 'num' ? c.num : ''}`).join();
      if (box.dataset.key === key) return;
      box.dataset.key = key;
      clear(box);
      box.append(...cards.map((c) => cardEl(c, true)));
    });
  }

  private renderStall(): void {
    const { t } = this;
    const g = t.game;
    if (!this.rules.market) return;
    const drawing = t.myTurn && g.stage === 'draw' && !g.lily;
    const open = drawing ? openStall(g).map((c) => c.id) : [];
    this.stall.forEach((el, i) => {
      if (el === this.taken) return;
      const card = g.stall?.[i];
      const id = card ? String(card.id) : '';
      if (el.dataset.card !== id) {
        el.dataset.card = id;
        clear(el);
        if (card) el.append(cardEl(card));
      }
      el.classList.toggle('invite', !!card && open.includes(card.id));
      el.classList.toggle('empty', !card);
      el.setAttribute('aria-label', card ? `Stall card, ${cardEl(card).getAttribute('aria-label')}` : 'Empty stall place');
    });
  }

  /** A moth sits on every card in the piles that the veil covers. */
  markVeiled(): void {
    const { t } = this;
    const suit = t.game.veilSuit;
    if (!suit) return;
    for (const pile of [t.discardEl, ...(t.underEl ? [t.underEl] : []), ...this.stall]) {
      const top = pile.querySelector<HTMLElement>('.card:last-of-type');
      const veiled = !!top?.classList.contains(`s-${suit}`);
      pile.classList.toggle('veiled', veiled);
      const moth = pile.querySelector(':scope > .pile-moth');
      if (veiled && !moth) pile.append(h('i.pile-moth', { html: icon('moth'), 'aria-hidden': 'true' }));
      else if (!veiled) moth?.remove();
    }
  }

  private renderTray(): void {
    if (!this.tray) return;
    const ready = ACTIVE.some((m) => medallionReady(this.t.game, m));
    this.tray.classList.toggle('ready', ready);
    const used = this.t.game.used ?? [];
    this.tray.querySelectorAll<HTMLElement>('.asc-medal').forEach((el) => el.classList.toggle('used', used.includes(el.dataset.medal as MedallionId)));
  }

  /* ---------- The tray ---------- */

  openTray(): void {
    const { t, rules } = this;
    const g = t.game;
    fx('ascent.tray');
    const medals = (rules.medallions ?? []).map((id) => {
      const info = MEDALLIONS[id];
      const ready = medallionReady(g, id);
      const spent = (g.used ?? []).includes(id);
      const use = info.use
        ? h('button.btn.primary.small.use-btn', { 'data-testid': `use-${id}`, class: ready ? '' : 'inactive', onclick: () => { if (ready) void this.useMedallion(id as ActiveMedallion); else invalid(use, spent ? 'You have used it this round.' : this.whyNot(id as ActiveMedallion)); } }, info.use)
        : null;
      return h('div.tray-medal', { 'data-testid': `tray-${id}`, class: spent ? 'spent' : '' }, infoRow(medalEl(id, 'big'), info.name, info.text, null), use);
    });
    const host = ascentGuardian(t.match);
    const rule = this.ruleSet;
    const row = (ic: string, name: string, text: string) => infoRow(h('span.asc-row-icon', { html: icon(ic) }), name, text);
    paperSheet('At this table', [
      ...medals,
      rule ? row(RULE_ICON[rule], RULE_SETS[rule].name, RULE_SETS[rule].line) : null,
      host ? row(TRICK_ICON[host], GUARDIANS[host].trick, GUARDIANS[host].line) : null,
      host ? row('thorncrown', 'Thorned Crown', `Only ${GUARDIANS[host].title} may add to their own laid-down groups.`) : null,
      ...(rules.packets ?? []).map((p) => row(PACKET_ICON[p], PACKET_INFO[p].name, PACKET_INFO[p].text)),
    ], { cls: 'tray-sheet' });
  }

  private whyNot(id: ActiveMedallion): string {
    const g = this.t.game;
    if (!this.t.myTurn) return 'Wait for your turn.';
    if (id === 'carrot' && g.stage === 'draw') return 'Your last discard can’t be taken back.';
    if (id !== 'shell' && g.stage === 'play') return 'Use it before you draw.';
    return 'There aren’t enough cards in the pile.';
  }

  async useMedallion(id: ActiveMedallion): Promise<void> {
    const { t } = this;
    closeAllSheets();
    if (id === 'shell') {
      if (t.selected.length === 1) { this.tradeAway(t.selected[0]); return; }
      const sheet = paperSheet('Trade which card?', [
        h('p.asc-small', null, 'It goes to the bottom of the draw pile, and you take the top card.'),
        h('div.pick-cards', { 'data-testid': 'shell-picker' }, t.me.hand.map((c) => h('button.pick-card', { 'data-testid': `pick-${c.id}`, onclick: () => { void sheet.close(); this.tradeAway(c.id); } }, cardEl(c)))),
      ]);
      return;
    }
    await t.enqueue(() => t.doAction({ type: 'useMedallion', id }, this.tray).then(() => undefined));
  }

  private tradeAway(cardId: number): void {
    void this.t.enqueue(() => this.t.doAction({ type: 'useMedallion', id: 'shell', cardId }, this.tray).then(() => undefined));
  }

  /** The Lily Pad's two cards, which wait until she keeps one. */
  openLily(): void {
    const { t } = this;
    const pair = t.game.lily;
    if (!pair || this.lilySheet) return;
    const sheet = paperSheet('Keep one', [
      h('p.asc-small', null, 'The other goes to the bottom of the draw pile.'),
      h('div.pick-cards.two', { 'data-testid': 'lily-picker' }, pair.map((c) => h('button.pick-card', { 'data-testid': `pick-${c.id}`, onclick: () => {
        void sheet.close();
        void t.enqueue(() => t.doAction({ type: 'lilyPick', cardId: c.id }, null).then(() => undefined));
      } }, cardEl(c)))),
    ], { dismissable: false, onClose: () => { this.lilySheet = null; } });
    this.lilySheet = sheet;
  }

  /* ---------- Wild Swap ---------- */

  /** The laid-down Wilds this card could be traded for now. */
  swaps(card: Card | undefined): { group: LaidGroup; wildId: number }[] {
    const { t } = this;
    if (!card || !this.rules.swap || t.game.swapped || !t.myTurn || t.game.stage !== 'play') return [];
    return t.game.groups.flatMap((group) => swapsFor(group, card).map((wildId) => ({ group, wildId })));
  }

  showSwaps(card: Card | undefined): void {
    if (!this.rules.swap) return;
    const ids = new Set(this.swaps(card).map((s) => String(s.wildId)));
    this.t.laidEl.querySelectorAll<HTMLElement>('.card.wild').forEach((el) => el.classList.toggle('can-swap', ids.has(el.dataset.cardId!)));
    if (ids.size > 0 && teachOnce('swap-tap')) {
      const wild = this.t.laidEl.querySelector('.can-swap');
      wild?.scrollIntoView({ block: 'nearest' });
      tooltip(wild, 'Tap the glowing Wild to trade for it.');
    }
  }

  /** The Wild a tap at this point means, if the chosen card could be traded for it. Its reach is a full thumb wide. */
  swapAt(groupId: number, x: number, card: Card | undefined): number | null {
    if (!card) return null;
    const here = this.swaps(card).filter((s) => s.group.id === groupId);
    if (here.length === 0) return null;
    const near = here.map((s) => {
      const r = rectOf(this.t.laidEl.querySelector(`[data-group-id="${groupId}"] [data-card-id="${s.wildId}"]`)!);
      return { id: s.wildId, gap: Math.abs(x - (r.left + r.width / 2)) };
    }).sort((a, b) => a.gap - b.gap)[0];
    // Where the card could also be added to the group, only a tap on the Wild itself is a swap.
    const group = here[0].group;
    const alsoHits = this.t.me.laidDown && this.t.hitTargets(card).includes(group);
    return !alsoHits || near.gap <= 22 ? near.id : null;
  }

  swap(cardId: number, groupId: number, wildId: number): void {
    const el = this.t.laidEl.querySelector(`[data-card-id="${wildId}"]`);
    void this.t.enqueue(() => this.t.doAction({ type: 'swapWild', cardId, groupId, wildId }, el).then(() => undefined));
  }

  /* ---------- Magpie ---------- */

  sendMagpie(cardId: number): void {
    const { t } = this;
    const choices = magpieChoices(t.game);
    if (choices.length === 0) { invalid(t.primaryBtn, 'There’s nothing it can fetch yet.'); return; }
    const sheet = paperSheet('Fetch which card?', [
      h('p.asc-small', null, `From the last ${MAGPIE_REACH} discards. This is your draw.`),
      h('div.pick-cards', { 'data-testid': 'magpie-picker' }, choices.slice().reverse().map((c) => h('button.pick-card', { 'data-testid': `pick-${c.id}`, onclick: () => {
        void sheet.close();
        void t.enqueue(() => t.doAction({ type: 'magpie', cardId, takeId: c.id }, t.primaryBtn).then(() => undefined));
      } }, cardEl(c)))),
    ]);
  }

  /* ---------- Moments ---------- */

  /** What this round brings, shown before its first turn. */
  async roundOpens(): Promise<void> {
    const { t, rules: r } = this;
    if (!this.on) return;
    if (r.flower && this.flower) {
      fx('twist.flower');
      sfx('flowerOpen');
      const c = center(rectOf(this.flower));
      burst(c.x, c.y, 10, ['petal'], 60);
      await Promise.all([
        animate(this.flower, [{ transform: 'scale(.3) rotate(-60deg)' }, { transform: 'scale(1.25) rotate(8deg)', offset: 0.7 }, { transform: 'none' }], { ms: 520, ease: 'ease-out', fill: 'none' }),
        this.say(`${t.game.flowerNum}s are wild this round`),
      ]);
    }
    if (r.veil && this.trick) {
      fx('twist.veil');
      sfx('wispPuff');
      void animate(this.trick, [{ transform: 'translateY(-2rem) rotate(-14deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { ms: 460, ease: SPRING, fill: 'none' });
      await this.say(`Moths settle on ${SUIT_NAME[t.game.veilSuit!]}`);
    }
    await this.teachHand();
  }

  /** A short banner over the cloth. */
  async say(text: string, hold = 620): Promise<void> {
    const { t } = this;
    const el = h('div.banner.twist-banner', { 'data-testid': 'twist-banner', role: 'status', style: `top:${rectOf(t.clothEl).top - rectOf(t.fxEl).top + t.rem * 13}px` }, text);
    t.fxEl.append(el);
    await animate(el, [{ transform: 'translate(-50%, 1rem)', opacity: 0 }, { transform: 'translate(-50%, 0)', opacity: 1 }], { ms: 240, ease: SPRING });
    await pause(hold);
    await animate(el, [{ opacity: 1 }, { opacity: 0 }], { ms: 160 });
    el.remove();
  }

  /** The first time a new kind of card reaches her hand, one sentence says what it does. */
  async teachHand(): Promise<void> {
    if (!this.on) return;
    for (const c of this.t.me.hand) await this.teachCard(c);
  }

  async teachCard(c: Card): Promise<void> {
    const packet: Packet | null = c.kind === 'reverse' || c.kind === 'magpie' ? c.kind : c.kind === 'num' ? (c.alt ? 'twin' : c.growing ? 'seedling' : null) : null;
    if (!packet || !this.on || !this.t.alive || !teachOnce(packet)) return;
    await new Promise<void>((resolve) => {
      const sheet = paperSheet(`A new card: ${PACKET_INFO[packet].name}`, [
        infoRow(h('span.asc-packet', null, picture(`packet-${packet}`)), PACKET_INFO[packet].name, PACKET_INFO[packet].text),
        h('button.btn.primary', { 'data-testid': 'teach-ok', onclick: () => void sheet.close() }, 'Got it'),
      ], { onClose: resolve });
    });
  }

  private chipBox(seat: number, w = 28): Box {
    const c = rectOf(this.t.chips[seat]);
    return { left: c.left + c.width / 2 - w / 2, top: c.top + c.height / 2 - w * 0.75, width: w, height: w * 1.5 };
  }

  /** Flies a card into her hand, where its place is already made. */
  private async intoHand(card: Card, from: Box, flip = false): Promise<void> {
    const { t } = this;
    t.renderHand();
    const el = t.handEls.get(card.id);
    if (!el) return;
    el.classList.add('incoming');
    await flyCard(t, card, from, t.handSpotRect(card.id), flip, 320);
    el.classList.remove('incoming');
    t.squash(el);
  }

  /** Plays out an event only the new Tower has. */
  async present(e: GameEvent): Promise<void> {
    const { t } = this;
    switch (e.type) {
      case 'stall': {
        this.renderStall();
        break;
      }
      case 'grow': {
        // Only she knows what's in her hand, so no one else's growing shows.
        if (e.seat !== 0) break;
        fx('twist.grow');
        sfx('grow');
        t.renderHand();
        t.renderPanel();
        for (const c of e.cards) {
          const el = t.handEls.get(c.id);
          if (!el) continue;
          const p = center(rectOf(el));
          burst(p.x, p.y - t.rem * 3, 5, ['sparkle'], 34);
          void animate(el.querySelector('.card')!, [{ transform: 'scale(1)' }, { transform: 'scale(1.1)', offset: 0.4 }, { transform: 'scale(1)' }], { ms: 320, ease: 'ease-out', fill: 'none' });
        }
        await pause(200);
        break;
      }
      case 'reverse': {
        fx('twist.reverse');
        sfx('turnRound');
        this.render();
        if (this.arrow) void animate(this.arrow, [{ transform: 'scale(1)' }, { transform: 'scale(1.6) rotate(200deg)', offset: 0.6 }, { transform: 'scale(1) rotate(360deg)' }], { ms: 520, ease: 'ease-in-out', fill: 'none' });
        if (t.game.playerCount === 2) await this.say(e.seat === 0 ? 'You go again' : `${nameOf(t, e.seat)} goes again`);
        else await this.say('Play turns round');
        break;
      }
      case 'cocoa': {
        fx('twist.cocoa');
        sfx('tierFlourish');
        this.render();
        t.setFace(e.seat, 'intense');
        void animate(t.chips[e.seat], [{ transform: 'none' }, { transform: 'translateY(-.5rem) rotate(-2deg)' }, { transform: 'translateY(.1rem) rotate(2deg)' }, { transform: 'translateY(-.4rem) rotate(-1deg)' }, { transform: 'none' }], { ms: 520, fill: 'none' });
        await this.say('Double turn!');
        break;
      }
      case 'prizeWon': {
        fx('twist.prize');
        sfx('unlock');
        const from = this.trick ? rectOf(this.trick.querySelector('.card') ?? this.trick) : rectOf(t.drawEl);
        this.render();
        const to = e.seat === 0 ? { left: rectOf(t.handEl).left + rectOf(t.handEl).width / 2 - 20, top: rectOf(t.handEl).top, width: 40, height: 60 } : this.chipBox(e.seat);
        await flyCard(t, e.card, from, to, false, 420, 0, true);
        await this.say(e.seat === 0 ? 'The Prize Wild is yours next round' : `${nameOf(t, e.seat)} wins the Prize Wild`, 800);
        break;
      }
      case 'swap': {
        fx('twist.swap');
        sfx('swap');
        const wildEl = t.laidEl.querySelector(`[data-card-id="${e.wild.id}"]`);
        const spot: Box = wildEl ? rectOf(wildEl) : rectOf(t.laidEl);
        const from: Box = e.seat === 0 ? t.lastFrom.get(e.card.id) ?? rectOf(t.handEl) : this.chipBox(e.seat);
        t.renderLaid();
        t.renderChips();
        const placed = t.laidEl.querySelector<HTMLElement>(`[data-card-id="${e.card.id}"]`);
        placed?.classList.add('in-flight');
        await Promise.all([
          flyCard(t, e.card, from, placed ? rectOf(placed) : spot, false, 340, 0, true).then(() => placed?.classList.remove('in-flight')),
          e.seat === 0 ? this.intoHand(e.wild, spot) : flyCard(t, e.wild, spot, this.chipBox(e.seat), false, 340),
        ]);
        if (e.seat !== 0) await this.say(`${nameOf(t, e.seat)} takes a Wild`, 500);
        break;
      }
      case 'magpie': {
        fx('twist.magpie');
        sfx('magpie');
        const pile = rectOf(t.discardEl);
        const from: Box = e.seat === 0 ? t.lastFrom.get(e.magpie.id) ?? rectOf(t.handEl) : this.chipBox(e.seat);
        t.renderHand();
        await flyCard(t, e.magpie, from, pile, false, 300, 0, true);
        t.renderPiles();
        t.renderChips();
        if (e.seat === 0) await this.intoHand(e.card, pile);
        else {
          await flyCard(t, e.card, pile, this.chipBox(e.seat), false, 300);
          await this.say(`${nameOf(t, e.seat)} sends a Magpie`, 500);
        }
        break;
      }
      case 'medallion': await this.presentMedallion(e.id, e.cards ?? []); break;
    }
  }

  private async presentMedallion(id: MedallionId, cards: Card[]): Promise<void> {
    const { t } = this;
    fx('twist.medallion');
    sfx('medallion');
    const el = this.tray?.querySelector(`[data-medal="${id}"]`);
    if (el) void animate(el, [{ transform: 'scale(1)' }, { transform: 'scale(1.5) rotate(-8deg)', offset: 0.4 }, { transform: 'scale(1)' }], { ms: 480, ease: 'ease-out', fill: 'none' });
    if (id === 'thimble') { await this.say('Briar’s Thimble! The Skip missed', 800); return; }
    if (id === 'spectacles') { t.renderPiles(); await this.peekMoment(); return; }
    if (id === 'lily') { t.renderPiles(); return; }
    if (id === 'carrot') {
      const from = rectOf(t.discardEl);
      t.renderPiles();
      await this.intoHand(cards[0], from);
      return;
    }
    if (id === 'shell') {
      const gone = [...t.lastFrom.entries()][0];
      const pile = rectOf(t.drawEl);
      t.renderHand();
      if (gone) await flyCard(t, null, gone[1], pile, false, 260, 0, true);
      await this.intoHand(cards[0], pile, true);
      t.renderPiles();
      await this.teachCard(cards[0]);
    }
  }

  /** The top card turns face up for her, and stays so until someone draws it. */
  private async peekMoment(): Promise<void> {
    const top = this.t.drawEl.querySelector<HTMLElement>('.peek');
    if (top) await animate(top, [{ transform: 'rotateY(90deg)' }, { transform: 'none' }], { ms: 260, ease: SPRING, fill: 'none' });
  }

  /** The stall place a card has just left, empty until the next card reaches it. */
  private taken: HTMLElement | null = null;

  /** Lifts a card off the stall, and says where it lay. */
  takeFrom(cardId: number): HTMLElement | null {
    const el = this.stall.find((s) => s.dataset.card === String(cardId)) ?? null;
    if (el) { clear(el); this.taken = el; }
    return el;
  }

  /** After a stall card is taken, the next one comes off the pile. */
  async refill(): Promise<void> {
    const { t } = this;
    const el = this.taken;
    if (!el) return;
    this.taken = null;
    el.dataset.card = '';
    this.renderPiles();
    const card = t.game.stall?.find((c) => String(c.id) === el.dataset.card);
    if (!card) return;
    const face = el.querySelector<HTMLElement>('.card');
    if (!face) return;
    face.style.visibility = 'hidden';
    await flyCard(t, card, rectOf(t.drawEl), rectOf(el), true, 260);
    face.style.visibility = '';
  }

  close(): void {
    setBlooming(undefined);
  }
}

/** The line in the discard history for what happened between discards. */
export function historyNote(t: { match: Table['match'] }, e: HistoryEntry): string | null {
  const who = !('seat' in e) ? '' : e.seat === 0 ? 'You' : BOTS[t.match.lineup[e.seat - 1]]?.name ?? '';
  if (e.kind === 'gift') return 'Everyone gave the next player a card';
  if (e.kind === 'swap') return `${who} traded for a Wild`;
  if (e.kind === 'magpie') return `${who} sent a Magpie`;
  return null;
}
