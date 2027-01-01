import { SUITS, type Card, type Packet } from './types.ts';

/** Every packet, in the order of their card ids. The classic deck is 0 to 107. */
export const PACKETS: readonly Packet[] = ['reverse', 'twin', 'seedling', 'magpie'];
/** The Prize Wilds. One is on display while the last winner holds another, and the Acorn can keep a third. */
export const PRIZE_IDS: readonly number[] = [124, 125, 126];
/** The two numbers of each Twin, by color. */
export const TWIN_NUMBERS = { rose: [2, 3], moss: [5, 6], moonstone: [8, 9], honey: [11, 12] } as const;

/** One packet's four cards. Their ids never depend on what else is in the deck. */
export function packetCards(packet: Packet): Card[] {
  const first = 108 + PACKETS.indexOf(packet) * 4;
  return SUITS.map((suit, i): Card => {
    const id = first + i;
    if (packet === 'twin') return { id, kind: 'num', num: TWIN_NUMBERS[suit][0], alt: TWIN_NUMBERS[suit][1], suit };
    if (packet === 'seedling') return { id, kind: 'num', num: 1, suit, growing: true };
    return { id, kind: packet };
  });
}

export function createDeck(packets: readonly Packet[] = []): Card[] {
  const deck: Card[] = [];
  let id = 0;
  for (let copy = 0; copy < 2; copy++) {
    for (const suit of SUITS) {
      for (let num = 1; num <= 12; num++) deck.push({ id: id++, kind: 'num', num, suit });
    }
  }
  for (let i = 0; i < 8; i++) deck.push({ id: id++, kind: 'wild' });
  for (let i = 0; i < 4; i++) deck.push({ id: id++, kind: 'skip' });
  for (const packet of PACKETS) if (packets.includes(packet)) deck.push(...packetCards(packet));
  return deck;
}

/** A number card or a Wild: what can be built with, and what can be picked up from the discards. */
export function isPlain(card: Card): boolean {
  return card.kind === 'num' || card.kind === 'wild';
}

/** A card as it goes back among the others: a Seedling starts again from 1. */
export function replanted(card: Card): Card {
  return card.kind === 'num' && card.growing && card.num !== 1 ? { ...card, num: 1 } : card;
}

/** Whether a card is wild this round because of its number. A Twin counts if either number is the flower. */
export function isFlower(card: Card, flower: number | undefined): boolean {
  return flower !== undefined && card.kind === 'num' && (card.num === flower || card.alt === flower);
}

export function cardPoints(card: Card): number {
  if (card.kind === 'wild') return 25;
  if (card.kind !== 'num') return 15;
  return Math.max(card.num, card.alt ?? 0) >= 10 ? 10 : 5;
}

export function handPoints(hand: readonly Card[]): number {
  let total = 0;
  for (const c of hand) total += cardPoints(c);
  return total;
}

const SUIT_NAME = { rose: 'Rose', moss: 'Moss', moonstone: 'Moonstone', honey: 'Honey' } as const;
const KIND_NAME = { wild: 'Wild', skip: 'Skip', reverse: 'Reverse', magpie: 'Magpie' } as const;

export function cardLabel(card: Card): string {
  if (card.kind !== 'num') return KIND_NAME[card.kind];
  if (card.alt !== undefined) return `Twin, ${SUIT_NAME[card.suit]} ${card.num} or ${card.alt}`;
  return `${SUIT_NAME[card.suit]} ${card.num}${card.growing ? ' Seedling' : ''}`;
}
