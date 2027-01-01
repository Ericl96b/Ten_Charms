// What's in the new Tower: its rule sets, Guardians, medallions, seed packets and Sable's prices. One list each, so
// taking something out of rotation is a one-line change.
import type { BotId } from '../bots/profiles.ts';
import type { MedallionId, Packet } from '../engine/types.ts';

export type RuleSetId = 'swap' | 'flower' | 'market' | 'gift';
export type GuardianId = 'nightshade' | 'lunaria' | 'marisol' | 'marigold' | 'hoot' | 'pip';
export type DecorId = 'lanterns' | 'boxes' | 'chimes' | 'pennants' | 'cat' | 'balloon';

export const RULE_SETS: Record<RuleSetId, { name: string; line: string }> = {
  swap: { name: 'Wild Swap', line: 'Hold the exact card a laid-down Wild stands for? Trade it for the Wild, once a turn.' },
  flower: { name: 'Flower of the Round', line: 'Each round one number is also wild. A new one blooms every round.' },
  market: { name: 'Market Stall', line: 'Draw from three face-up cards or the pile. The discards stay shut.' },
  gift: { name: 'Parting Gift', line: 'Before each round, everyone passes one card to the next player.' },
};
export const RULE_IDS = Object.keys(RULE_SETS) as RuleSetId[];

export type GuardianLine = 'first' | 'sheWon' | 'theyWon' | 'fifth' | 'lose' | 'win';
export type GuardianInfo = { title: string; trick: string; line: string; lines: Record<GuardianLine, string> };

export const GUARDIANS: Record<GuardianId, GuardianInfo> = {
  nightshade: {
    title: 'Nightshade', trick: 'Moth Veil',
    line: "Each round, moths settle on one color. Cards of that color can't be taken from the discards or the stall.",
    lines: {
      first: 'You climbed all this way to lose? How sweet.', sheWon: 'You again. My moths have been sulking.', theyWon: 'Back so soon? I kept your petals.',
      fifth: 'We should just keep a chair here for you.', lose: "Take the stair, then. I'll be awake.", win: 'Down you go, little moth.',
    },
  },
  lunaria: {
    title: 'Lady Lunaria', trick: 'Moonlit Fog',
    line: "Fog hides how many cards everyone holds.",
    lines: {
      first: 'I wove these clouds myself. Mind your step.', sheWon: "You found the way through. I've moved it.", theyWon: 'Still lost, little rose? The fog missed you.',
      fifth: 'I know your step in the mist by now.', lose: 'The sky clears for you. Go on up.', win: 'Rest. The mist will keep your place.',
    },
  },
  marisol: {
    title: 'Queen Marisol', trick: 'The Tide and the Current',
    line: 'High tide shuts the discards. Low tide opens the top two. When the tide comes in, everyone passes a card.',
    lines: {
      first: 'You climbed above the clouds. I brought the sea.', sheWon: 'The tide went out for you once. It comes back.', theyWon: 'Still damp from last time, my dear?',
      fifth: 'Even the sea looks forward to you.', lose: 'Well swum. The tide carries you up.', win: 'Every wave goes home. So should you.',
    },
  },
  marigold: {
    title: 'Marigold', trick: 'The Prize Wild',
    line: 'The first to lay down each round starts the next one holding the Prize Wild.',
    lines: {
      first: "I'm a Guardian today! I brought the good Wild.", sheWon: "You won last time! I've hidden the rest.", theyWon: 'I kept everything from last time. Everything.',
      fifth: 'I saved you a seat. I save everything.', lose: 'Fine, go up. I have forty more at home.', win: 'Into the hoard it goes!',
    },
  },
  hoot: {
    title: 'Professor Hoot', trick: 'Open Book',
    line: "Everyone's first two dealt cards lie face up until they leave the hand.",
    lines: {
      first: 'Open books tonight. Two cards, face up.', sheWon: "I've reviewed our last match. Forty-one notes.", theyWon: 'I have a theory about last time. Shall we?',
      fifth: "At this point you're practically faculty.", lose: 'Fascinating. I shall cite you.', win: 'Class dismissed.',
    },
  },
  pip: {
    title: 'Pip Wide Awake', trick: 'Too Much Cocoa',
    line: 'Every third Pip turn is a double turn. Three dots count down to it.',
    lines: {
      first: "I had cocoa. So much cocoa. I'm SO awake.", sheWon: "I didn't sleep! I practiced! I didn't sleep!", theyWon: 'I won last time! Or was that a dream?',
      fifth: 'You make staying up late worth it.', lose: "Oh. There's... the yawn...", win: "I'm telling EVERYONE. After a nap.",
    },
  },
};
/** The Guardians in the shuffle from the start. Pip joins once each of these has been beaten. */
export const FIRST_GUARDIANS: readonly GuardianId[] = ['nightshade', 'lunaria', 'marisol', 'marigold', 'hoot'];
export const SURPRISE_GUARDIAN: GuardianId = 'pip';

export type MedallionInfo = { name: string; text: string; use?: string };
export const MEDALLIONS: Record<MedallionId, MedallionInfo> = {
  pillow: { name: "Pip's Pillow", text: 'The first floor you lose costs no heart. Then it is used up.' },
  raft: { name: "Otto's Raft", text: 'Your Runs and Color runs need one card fewer, never under three.' },
  carrot: { name: "Mallow's Carrot", text: "Once a round, take back your last discard instead of drawing, if it's still in the pile.", use: 'Take it back' },
  spectacles: { name: "Hoot's Spectacles", text: 'Once a round, peek at the top of the draw pile before you draw.', use: 'Peek' },
  bubble: { name: "Finn's Bubble", text: 'Cards left in your hand cost half their points, rounded up.' },
  ribbon: { name: "Coral's Ribbon", text: 'One more petal from every floor.' },
  acorn: { name: "Marigold's Acorn", text: 'Keep one leftover card for your next round, with one fewer dealt.' },
  thimble: { name: "Briar's Thimble", text: 'Once a round, a Skip aimed at you misses.' },
  shell: { name: "Shelby's Shell", text: 'Once a round, on your turn, trade a card from your hand for the top of the draw pile.', use: 'Trade a card' },
  lily: { name: "Fennel's Lily Pad", text: 'Once a round, draw two cards and keep one.', use: 'Draw two' },
};
export const MEDALLION_IDS = Object.keys(MEDALLIONS) as MedallionId[];
export const MEDALLION_LIMIT = 3;

export const PACKET_INFO: Record<Packet, { name: string; plural: string; text: string }> = {
  reverse: { name: 'Reverse', plural: 'Reverses', text: 'Discard it to turn the direction of play. With two at the table, you go again.' },
  twin: { name: 'Twin', plural: 'Twins', text: 'One card with two neighboring numbers. It counts as either.' },
  seedling: { name: 'Seedling', plural: 'Seedlings', text: 'Starts at 1 and grows by 1 at the start of each of your turns while you hold it.' },
  magpie: { name: 'Magpie', plural: 'Magpies', text: 'Use it instead of drawing to fetch any number card or Wild from the last five discards.' },
};

/** Sable's stock: what joins the pools, and what only decorates. Always all in stock. */
export const PACKET_PRICES: Partial<Record<Packet, number>> = { magpie: 15 };
export const MEDALLION_PRICES: Partial<Record<MedallionId, number>> = { acorn: 25, thimble: 30, shell: 35, lily: 40 };
export const HEART_PRICE = 30;
export const DECOR: Record<DecorId, { name: string; price: number }> = {
  boxes: { name: 'Window boxes', price: 20 },
  chimes: { name: 'Wind chimes', price: 25 },
  pennants: { name: 'Pennants', price: 30 },
  lanterns: { name: 'Lantern string', price: 35 },
  cat: { name: 'A sleeping cat', price: 40 },
  balloon: { name: 'Moon balloon', price: 50 },
};
export const DECOR_IDS = Object.keys(DECOR) as DecorId[];
/** A card back and a tablecloth, kept with the others in Collection. */
export const KEEPSAKE_PRICES: Record<'stargazer' | 'tower-garden', number> = { stargazer: 60, 'tower-garden': 60 };

/** What Sable says at the stall. */
export const STALL_LINES: readonly string[] = [
  'Petals only, darling. I have standards.',
  'Found it. Mostly legally.',
  'Take your time. I counted everything twice.',
  'For you? The same price as everyone.',
  'Touch gently. Some of it is still asleep.',
];
export const STALL_THANKS: readonly string[] = ['A pleasure. Truly.', 'It suits you. I knew it would.', 'Gone to a good home.'];

export const PETALS = { phase: 1, clear: 2, first: 1, guardian: 5, ribbon: 1, allPlanted: 5 } as const;

/** Who sits at ordinary tables, by set. The last entry covers every set above it. Sable runs the stall, so never plays. */
export const TABLE_POOLS: readonly (readonly BotId[])[] = [
  ['pip', 'marigold', 'mallow', 'lumi'],
  ['marigold', 'mallow', 'lumi', 'briar', 'fennel', 'shelby', 'otto'],
  ['briar', 'fennel', 'otto', 'coral', 'finn', 'velvet'],
  ['velvet', 'mossback', 'inka', 'barnaby', 'hoot', 'coral', 'finn'],
];
/** Each set has at least two tables of every size. The other four are drawn at these odds, out of 20. */
export const TABLE_ODDS: readonly number[] = [5, 11, 4];
