// The new Tower's home, the turn of a new set's rule card, the floor intro, and starting a floor. The classic Tower
// has its own screens (tower.ts), up the Secret Stair.
import { BOTS, TOWER_HEARTS } from '../../content.ts';
import { displayPhase, phaseFor, phaseText } from '../../engine/phases.ts';
import { GUARDIANS, PACKET_INFO, RULE_SETS } from '../../meta/ascent-data.ts';
import { ascentRules, currentTry, endAscent, goalText, setOf, startAscent, stepOf, tableOf } from '../../meta/ascent.ts';
import { ascentOf } from '../../meta/save.ts';
import { skyName } from '../../meta/tower.ts';
import { app, persist, show } from '../app.ts';
import { icon, portraitEl, warmTableArt } from '../art.ts';
import { PACKET_ICON, RULE_ICON, TRICK_ICON, medalRow, medallionSheet, packetLine, paperSheet, infoRow, pathStrip, petalsPill, picture, ready, ruleSheet } from '../ascent/parts.ts';
import { towerDecor } from '../ascent/decor.ts';
import { setMusicLayers, sfx, type MusicId } from '../audio/audio.ts';
import { h } from '../dom.ts';
import { SOFT, SPRING, animate, finishAll, fx, motion } from '../fx/motion.ts';
import { closeAllSheets, openSheet, tooltip, type Sheet } from '../overlays.ts';
import { loadKit, type TowerKit } from '../tower/art.ts';
import { heartEl, heartsRow } from '../tower/hearts.ts';
import { prepareTower, preload } from '../tower/paint.ts';
import { skyArt } from '../tower/sky.ts';
import { bottomNav, journey, mapMusic, resumeMatch, startFromMode } from './journey.ts';
import { ascentRunOver, openOffer } from './ascent-end.ts';
import { openStall, warmStall } from './stall.ts';
import { askToEnd, dealCards, skyClass, towerPicture } from './tower.ts';

const viewFloor = (): number => ascentOf(app.save).climb?.floor ?? 1;
const floorUnderWay = (): boolean => app.save.match?.mode.kind === 'ascent';

/** The Tower's music, in the layers this climb has reached. */
export function ascentMusic(): MusicId {
  setMusicLayers(setOf(viewFloor()));
  return 'tower';
}

export async function prepareAscentHome(): Promise<void> {
  const kit = await loadKit();
  await Promise.all([prepareTower(viewFloor()), preload(kit, [skyArt(setOf(viewFloor())), 'cage', 'heart-full', 'heart-empty'])]);
}

/** Opens the new Tower's home. `then` runs on it, such as going straight on to the next floor. */
export async function openAscentHome(then?: (home: HTMLElement) => void): Promise<void> {
  const kit = await loadKit();
  const home = ascentHome(kit);
  show(home, ascentMusic());
  fx('ascent.home');
  if (then) requestAnimationFrame(() => then(home));
  else setTimeout(() => { if (home.isConnected) void warmStall(); }, 700);
}

export function ascentHome(kit: TowerKit): HTMLElement {
  const save = app.save;
  const a = ascentOf(save);
  const { climb } = a;
  const floor = viewFloor();
  const tier = setOf(floor);
  const inProgress = floorUnderWay() && climb !== null;
  const { sky, view, settle } = towerPicture(kit, floor, a.best, (at) => towerDecor(a.shown, floor, at));

  const table = climb ? tableOf(climb) : null;
  const status = (() => {
    if (!climb || !table) return 'Every climb draws new rules, new tables and a new Guardian.';
    if (inProgress) {
      const g = save.match!.game;
      const me = g.players[0];
      return `Floor in progress · Phase ${me.phase === null ? 1 : displayPhase(g, me.phase)} of 3`;
    }
    if (climb.offer) return climb.offer.kind === 'medallion' ? 'A medallion is waiting for you.' : 'A new card is waiting to be planted.';
    return `${goalText(table.lineup.length, table.guardian)}.`;
  })();
  const label = !climb ? 'Begin a climb' : inProgress ? 'Resume' : climb.offer ? 'Choose' : 'Play';
  const chip = table?.guardian
    ? h('span.tw-chip.guardian', { 'data-testid': 'floor-chip', html: `${icon('crown')}<span>Guardian</span>` })
    : a.best > 0 ? h('span.tw-chip', { 'data-testid': 'floor-chip', html: `${icon('flag')}<span>Best ${a.best}</span>` }) : null;
  const first = (tier - 1) * 10 + 1;
  const panel = h('div.tw-panel.asc-panel', { 'data-testid': 'ascent-panel' },
    h('div.tw-panel-head', null,
      h('div', null,
        h('h2.tw-floor', { 'data-testid': 'ascent-floor' }, climb ? `Floor ${floor}` : 'A fresh climb'),
        h('p.tw-tier', { 'data-testid': 'ascent-tier' }, `Tier ${tier} · ${skyName(tier)}`),
      ),
      chip,
    ),
    climb ? pathStrip(climb) : null,
    climb ? h('div.asc-carry', null,
      h('button.asc-rule', { 'data-testid': 'rule-card', onclick: () => ruleSheet(climb.set.rule, `On Floors ${first} to ${first + 9}.`) },
        h('i', { html: icon(RULE_ICON[climb.set.rule]) }), h('span', null, RULE_SETS[climb.set.rule].name)),
      h('button.asc-medal-btn', { 'data-testid': 'medallions', 'aria-label': 'Your medallions', onclick: () => medallionSheet(climb.medallions) }, medalRow(climb.medallions)),
    ) : null,
    h('p.tw-status', { 'data-testid': 'ascent-status' }, status),
    h('button.btn.primary.play', { 'data-testid': 'ascent-play', html: `${icon('play')}<span>${label}</span>`, onclick: () => go() }),
    climb ? h('button.tw-end', { 'data-testid': 'end-ascent', onclick: () => confirmEnd() }, 'End this climb') : null,
  );
  const top = h('div.tw-top', null,
    h('button.round-btn', { 'aria-label': 'Back to the Crossroads', 'data-testid': 'ascent-back', html: icon('back'), onclick: () => back() }),
    h('h1.tw-title', null, h('span', null, 'The Tower')),
    heartsRow(climb?.hearts ?? TOWER_HEARTS, 'pill'),
  );
  const side = h('div.asc-side', null,
    petalsPill(a.petals),
    h('button.asc-stall-btn', { 'data-testid': 'to-stall', onclick: () => { fx('ascent.stall'); openStall(); } },
      h('span.asc-stall-face', null, portraitEl('sable', 'small', 'neutral')), h('b', null, "Sable's stall")),
  );
  const root = h('div.screen.tower-screen.asc-home', { class: skyClass(tier), 'data-screen': 'ascent-home', 'data-tier': String(tier) },
    h('div.tw-sky', null, sky), view, top, side, panel, bottomNav('journey'),
  );

  function back(): void {
    save.glade.lastMap = 'crossroads';
    persist();
    show(journey(), mapMusic());
  }
  function go(): void {
    if (!ascentOf(save).climb) {
      startAscent(save);
      persist();
      fx('ascent.climbStart');
      // The home behind shows the new path once its rule card has been turned over.
      void openAscentHome(() => goOn());
      return;
    }
    goOn();
  }
  function confirmEnd(): void {
    askToEnd(`Your climb will end on Floor ${ascentOf(save).climb!.floor}. Your best floor and your petals are kept.`, () => endAscent(save), (end) => {
      fx('ascent.climbEnded');
      ascentRunOver(end);
    });
  }

  settle(root, top, panel);
  return root;
}

/** Whatever comes next on the climb: the floor under way, a choice she has earned, a new set's rule, or the next floor. */
export function goOn(): void {
  const climb = ascentOf(app.save).climb;
  if (!climb) return;
  if (floorUnderWay()) { resumeMatch(app.save.match!); return; }
  if (climb.offer) { openOffer(() => void openAscentHome(() => goOn())); return; }
  if (!climb.set.shown) { revealSet(() => openAscentIntro()); return; }
  openAscentIntro();
}

/* ---------- A new set ---------- */

/** The set's rule card turns over, then its Guardian takes their place at the top of the path. */
export function revealSet(then: () => void): void {
  const climb = ascentOf(app.save).climb!;
  const { set } = climb;
  // Saved before it plays, so closing the app partway never shows it twice.
  set.shown = true;
  persist();
  fx('ascent.setReveal');
  const first = (set.tier - 1) * 10 + 1;
  const g = GUARDIANS[set.guardian];
  const rule = RULE_SETS[set.rule];
  const card = h('div.asc-flip', { 'data-testid': 'set-card' },
    h('div.asc-flip-back'),
    h('div.asc-flip-face', null, picture(`rule-${set.rule}`)),
  );
  const words = h('div.asc-reveal-rule', null,
    h('h2', { 'data-testid': 'set-rule' }, rule.name),
    h('p', null, rule.line),
  );
  const guardian = h('div.asc-reveal-guardian', { 'data-testid': 'set-guardian', 'data-bot': set.guardian },
    portraitEl(set.guardian, 'medium', 'intense'),
    h('div', null, h('small.kicker', null, `WAITING ON FLOOR ${first + 9}`), h('b', null, g.title), h('p', null, `${g.trick}. ${g.line}`)),
  );
  const seeds = set.tier === 1
    ? h('p.asc-reveal-seeds', { 'data-testid': 'set-packets', html: `${icon(PACKET_ICON[climb.packets[0]])}<span>In the deck this climb: ${packetLine(climb.packets)}</span>` }) : null;
  const go = h('button.btn.primary', { 'data-testid': 'set-go', onclick: () => void close() }, "Let's climb");
  const screen = h('div.overlay-screen.asc-reveal', { 'data-testid': 'set-reveal', 'data-rule': set.rule },
    h('div.dim'),
    h('div.asc-reveal-card', null, h('small.kicker', null, `FLOORS ${first} TO ${first + 9}`), card, words, guardian, seeds, go),
  );
  document.getElementById('overlays')!.append(screen);
  let closing = false;
  async function close(): Promise<void> {
    if (closing) return;
    closing = true;
    finishAll();
    await animate(screen, [{ opacity: 1 }, { opacity: 0 }], { ms: 200 });
    screen.remove();
    then();
  }
  void (async () => {
    await ready(`rule-${set.rule}`);
    if (motion.reduced) { card.classList.add('up'); return; }
    const s = motion.factor * motion.testScale;
    const later = [words, guardian, seeds, go].filter((e) => e !== null);
    for (const e of later) e.style.opacity = '0';
    const appear = (e: HTMLElement, y = 12) => { e.style.opacity = ''; return animate(e, [{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: 'none' }], { ms: 340, ease: SOFT, fill: 'backwards' }); };
    sfx('towerDeal');
    await animate(card, [{ transform: 'translateY(-40vh) rotate(-10deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { ms: 520, ease: SPRING, fill: 'backwards' });
    await new Promise((r) => setTimeout(r, 180 * s));
    await animate(card, [{ transform: 'none' }, { transform: 'rotateY(90deg) scale(1.06)' }], { ms: 180, ease: 'ease-in' });
    card.classList.add('up');
    sfx('towerFlip');
    await animate(card, [{ transform: 'rotateY(-90deg) scale(1.06)' }, { transform: 'none' }], { ms: 260, ease: SPRING });
    await appear(words);
    sfx('tierFlourish');
    await appear(guardian, -30);
    if (seeds) void appear(seeds);
    await appear(go);
  })();
}

/* ---------- The floor intro ---------- */

let introSheet: Sheet | null = null;

/** Draws the floor's phases if they haven't been, saved before they show, then opens its intro. */
export function openAscentIntro(): void {
  const climb = ascentOf(app.save).climb;
  if (!climb || introSheet) return;
  const attempt = currentTry(app.save);
  persist();
  const { lineup, guardian } = tableOf(climb);
  const rules = ascentRules(climb);
  const tier = setOf(climb.floor);
  const cards = attempt.phases.map((p, i) =>
    h('div.ph-card', { 'data-testid': `phase-card-${i + 1}` },
      h('div.ph-card-back', { 'aria-hidden': 'true' }),
      h('div.ph-card-face', null,
        h('span.ph-medal', null, String(i + 1)),
        h('b.ph-label', { 'data-testid': `phase-label-${i + 1}` }, phaseText(phaseFor(rules, 0, p))),
      ),
    ));
  const chip = (id: string, art: string, text: string, tell: string, cls = '') => {
    const el = h(`button.rule-chip${cls}`, { 'data-testid': id, html: `${icon(art)}<span>${text}</span>`, onclick: () => tooltip(el, tell) });
    return el;
  };
  const chips = h('div.fi-chips', null,
    chip('chip-rule', RULE_ICON[climb.set.rule], RULE_SETS[climb.set.rule].name, RULE_SETS[climb.set.rule].line),
    guardian ? chip('chip-trick', TRICK_ICON[guardian], GUARDIANS[guardian].trick, GUARDIANS[guardian].line) : null,
    guardian ? chip('chip-crown', 'thorncrown', 'Thorned Crown', `Only ${GUARDIANS[guardian].title} may add to their own laid-down groups.`) : null,
    h('button.rule-chip', { 'data-testid': 'chip-packets', html: `${climb.packets.map((p) => icon(PACKET_ICON[p])).join('')}<span>${climb.packets.length === 1 ? PACKET_INFO[climb.packets[0]].plural : 'New cards'}</span>`, onclick: () => packetSheet() }),
    h('span.rule-chip.hearts-chip', { 'data-testid': 'chip-hearts' },
      h('span.mini-hearts', null, Array.from({ length: TOWER_HEARTS }, (_, i) => heartEl(i < climb.hearts))),
      h('span', null, climb.hearts === 1 ? '1 heart left' : `${climb.hearts} hearts left`)),
  );
  const name = (b: (typeof lineup)[number]) => (b === guardian ? GUARDIANS[guardian].title : BOTS[b].name);
  warmTableArt(app.save.equipped.back, app.save.equipped.cloth);
  if (guardian) void ready(`scene-${guardian}`, ...(guardian === 'marisol' ? ['wave'] : []));
  introSheet = openSheet(h('div.floor-intro', { 'data-testid': 'ascent-intro' },
    h('small.kicker', null, `TIER ${tier} · ${skyName(tier).toUpperCase()}`),
    h('h2.fi-title', { 'data-testid': 'intro-title' }, guardian ? `Guardian Floor ${climb.floor}` : `Floor ${climb.floor}`),
    h('p.fi-sub', { 'data-testid': 'intro-goal' }, goalText(lineup.length, guardian)),
    h('div.ph-cards', { 'data-testid': 'phase-cards' }, cards),
    h('div.fi-opps', { 'data-testid': 'floor-opponents' }, lineup.map((b) =>
      h('div.fi-opp', { 'data-bot': b, class: b === guardian ? 'guardian' : '' }, portraitEl(b, 'medium', b === guardian ? 'intense' : 'neutral'), h('span', null, name(b))))),
    chips,
    h('button.btn.primary.play', { 'data-testid': 'begin-ascent-floor', html: `${icon('play')}<span>Begin floor</span>`, onclick: () => startAscentFloor() }),
  ), { className: 'floor-sheet', title: `Floor ${climb.floor}`, onClose: () => { introSheet = null; } });
  void dealCards(cards);
}

function packetSheet(): void {
  const climb = ascentOf(app.save).climb!;
  paperSheet('New cards in the deck', climb.packets.map((p) => infoRow(h('span.asc-packet', null, picture(`packet-${p}`)), `4 ${PACKET_INFO[p].plural}`, PACKET_INFO[p].text)));
}

export function startAscentFloor(): void {
  const { save } = app;
  const climb = ascentOf(save).climb!;
  const attempt = currentTry(save);
  closeAllSheets();
  fx('ascent.floorStart');
  startFromMode({ kind: 'ascent', floor: climb.floor }, tableOf(climb).lineup, 'tower', save.equipped.back, save.equipped.cloth, undefined, undefined, {
    phases: attempt.phases, rules: ascentRules(climb), seed: attempt.seed,
  });
}

/** The floor's place in its set, for the table's own label. */
export const floorStep = stepOf;
