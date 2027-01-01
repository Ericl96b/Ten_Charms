// How to Play: the rules in plain, friendly language.
import { phaseNumber, phaseSequence, phaseText } from '../../engine/phases.ts';
import { MEDALLION_LIMIT, PACKET_INFO, RULE_SETS } from '../../meta/ascent-data.ts';
import { coveOpen, crossroadsOpen, gladeOpen } from '../../meta/progress.ts';
import { app, persist } from '../app.ts';
import { cardEl, icon } from '../art.ts';
import { h } from '../dom.ts';
import { SOFT, animate } from '../fx/motion.ts';
import { noteToast } from '../overlays.ts';
import type { Card } from '../../engine/types.ts';

const c = (id: number, num: number, suit: 'rose' | 'moss' | 'moonstone' | 'honey'): Card => ({ id, kind: 'num', num, suit });
const WILD: Card = { id: 96, kind: 'wild' };
const SKIP: Card = { id: 104, kind: 'skip' };

function sample(cards: Card[]): HTMLElement {
  return h('div.sample', { 'aria-hidden': 'true' }, cards.map((x) => cardEl(x, true)));
}

/** The Moonlit Glade's list, with an example of each new kind of group. Shown once the Glade is open. */
function moonlitSection(sec: (title: string, ...body: (HTMLElement | string)[]) => HTMLElement): HTMLElement {
  const el = sec('Moonlit Phases',
    'Every match in the Moonlit Glade uses its own list of ten phases, with two new kinds of group. A Pair is a Set of exactly 2.',
    h('ol.phase-list', null, phaseSequence('moonlit').map((p) => h('li', null, h('b', null, `Phase ${phaseNumber(p)}`), h('span', null, phaseText(p))))),
    h('p', null, h('b', null, 'A Color run'), ' is cards in a row, all of one suit. It stays within 1 to 12, and a Wild takes the number and suit of its place.'),
    sample([c(20, 4, 'moss'), c(21, 5, 'moss'), WILD, c(22, 7, 'moss')]),
    h('p', null, h('b', null, 'Evens'), ' or ', h('b', null, 'Odds'), ' are cards whose numbers are all even, or all odd, in any suit. Numbers can repeat.'),
    sample([c(23, 2, 'rose'), c(24, 8, 'honey'), c(25, 8, 'moonstone'), c(26, 12, 'moss')]),
  );
  el.dataset.testid = 'moonlit-phases';
  return el;
}

/** Mermaid Cove's rules and its list of phases. Shown once the Cove is open. */
function coveSection(sec: (title: string, ...body: (HTMLElement | string)[]) => HTMLElement): HTMLElement {
  const el = sec('Mermaid Cove',
    'Every match in the Cove is played with the Tide. It turns after every two trips around the table, and the shell beside the draw pile counts the turns left. A skipped turn counts too.',
    h('p', null, h('b', null, 'Low tide'), ': two discards are in reach. Draw from the pile, or take either of the top two discards.'),
    h('p', null, h('b', null, 'High tide'), ': the discards are under water, so everyone draws from the pile. If the pile ever runs out, the top discard can be taken.'),
    h('p', null, h('b', null, 'The Current'), " runs only at Queen Marisol's table. Each time the tide comes in, everyone chooses one card, and all of them pass to the left at once."),
    'The Cove has its own list of ten phases, full of Runs and Color runs.',
    h('ol.phase-list', null, phaseSequence('cove').map((p) => h('li', null, h('b', null, `Phase ${phaseNumber(p)}`), h('span', null, phaseText(p))))),
  );
  el.dataset.testid = 'cove-howto';
  return el;
}

/** The Tower. Its rules, cards and medallions come from the lists the game itself uses. Shown once the Crossroads is open. */
function ascentSection(sec: (title: string, ...body: (HTMLElement | string)[]) => HTMLElement): HTMLElement {
  const list = (items: [string, string][]) => h('ul.how-list', null, items.map(([name, text]) => h('li', null, h('b', null, name), h('span', null, text))));
  const el = sec('The Tower',
    'Climb as high as you can. Each floor is a short match of three phases against one, two or three others. Against one, win the match. Against more, finish in the top two.',
    'You start each climb with three hearts, and losing a floor costs one. When the last is gone, the climb ends. Your best floor is kept forever.',
    h('p', null, h('b', null, 'Every ten floors'), ' bring a new rule and a new Guardian. Tap the path on the Tower to see who is waiting. Guardians wear the Thorned Crown, so no one can add to their groups. Finish ahead of the Guardian to win back a heart and plant a new kind of card.'),
    list(Object.values(RULE_SETS).map((r) => [r.name, r.line])),
    h('p', null, h('b', null, 'Planted cards'), ' join the deck for everyone until the climb ends, four at a time.'),
    list(Object.values(PACKET_INFO).map((p) => [p.name, p.text])),
    h('p', null, h('b', null, 'Medallions'), ` are yours alone. Choose one after the third, sixth and ninth floor of every ten, and carry up to ${MEDALLION_LIMIT}. At the table, tap them beside your score to see what they do and use them.`),
    h('p', null, h('b', null, 'Petals'), " come from every phase, floor and Guardian, and you keep them when a climb ends. Spend them at Sable's stall."),
  );
  el.dataset.testid = 'ascent-howto';
  return el;
}

/** The classic Tower, up the Secret Stair, in exactly the words of TOWER_SPEC.md §11.4. Shown once the Crossroads is open. */
function towerSection(sec: (title: string, ...body: (HTMLElement | string)[]) => HTMLElement): HTMLElement {
  const el = sec('The Secret Stair',
    'Climb as high as you can. Each floor is a short match of three phases, drawn at random from every phase in the game and played easiest first. Win the match to climb to the next floor.',
    'You start each climb with three hearts. Lose a floor and you lose a heart, then try that floor again with new phases. When your last heart is gone, the climb ends.',
    'Every tenth floor is a Guardian floor. The Guardian wears the Thorned Crown, so no one can add to their groups. Beat the Guardian to win back a heart.',
    "Every ten floors the sky changes and the tables grow tougher. From Tier 4, the Moonlit Fog hides everyone's card count. Your best floor is kept forever.",
  );
  el.dataset.testid = 'tower-howto';
  return el;
}

export function howToPlay(onClose: () => void): void {
  const screen = h('div.overlay-screen.page-screen.howto', { 'data-testid': 'howto', 'data-screen': 'howto' });
  const close = () => {
    onClose();
    void animate(screen, [{ transform: 'translateY(0)' }, { transform: 'translateY(100%)' }], { ms: 220, ease: 'ease-in' }).then(() => screen.remove());
  };
  const sec = (title: string, ...body: (HTMLElement | string)[]) => h('section.how-sec', null, h('h2.sec', null, title), ...body.map((b) => (typeof b === 'string' ? h('p', null, b) : b)));
  screen.append(
    h('div.page-top', null,
      h('button.round-btn', { 'aria-label': 'Back', html: icon('back'), onclick: close }),
      h('h1.game-title', null, 'How to Play'),
      h('i.spacer'),
    ),
    h('div.page-scroll', null,
      sec('The goal', 'Complete all ten phases, in order, before anyone else. When someone finishes the last one, the player among those finishers with the lowest score wins the match.'),
      sec('The phases', h('ol.phase-list', null, phaseSequence('standard').map((p) => h('li', null, h('b', null, `Phase ${p}`), h('span', null, phaseText(p)))))),
      sec('Sets, Runs and Color',
        h('p', null, h('b', null, 'A Set'), ' is cards of the same number. The suit doesn\'t matter.'),
        sample([c(0, 7, 'rose'), c(1, 7, 'moss'), c(2, 7, 'honey')]),
        h('p', null, h('b', null, 'A Run'), ' is cards in a row. The suit doesn\'t matter, and 12 is not followed by 1.'),
        sample([c(3, 4, 'moss'), c(4, 5, 'rose'), c(5, 6, 'honey'), c(6, 7, 'moonstone')]),
        h('p', null, h('b', null, 'A Color group'), ' is cards of one suit, with any numbers.'),
        sample([c(7, 2, 'moonstone'), c(8, 9, 'moonstone'), c(9, 11, 'moonstone')]),
      ),
      sec('Wilds and Skips',
        sample([WILD, SKIP]),
        'A Wild can stand in for any card in a group, but every group needs at least one regular card. You can even pick a Wild up from the discard pile.',
        'A Skip makes someone miss their next turn. Discard it and choose who. Skips can\'t go in groups, and they can\'t be picked up.',
      ),
      gladeOpen(app.save) ? moonlitSection(sec) : null,
      crossroadsOpen(app.save) ? ascentSection(sec) : null,
      crossroadsOpen(app.save) ? towerSection(sec) : null,
      coveOpen(app.save) ? coveSection(sec) : null,
      sec('Your turn',
        h('ol.steps', null,
          h('li', null, 'Draw one card, from the draw pile or the discard pile.'),
          h('li', null, 'Lay down your phase if you can. Tap cards, then tap a slot to build each group.'),
          h('li', null, 'Once your phase is down, you can hit.'),
          h('li', null, 'Discard one card to end your turn.'),
        ),
      ),
      sec('Hitting', 'After laying down your phase, add cards from your hand to any group on the table, yours or anyone else\'s. You can do it on the same turn you lay down.'),
      sec('Going out', 'When your hand is empty, you\'re out and the round ends right away. Everyone who laid down moves on to their next phase. Everyone else tries the same phase again.'),
      sec('Scoring',
        'Cards left in your hand count against you, so lower is better.',
        h('div.score-table', null,
          h('span', null, '1 to 9'), h('b', null, '5'),
          h('span', null, '10 to 12'), h('b', null, '10'),
          h('span', null, 'Skip'), h('b', null, '15'),
          h('span', null, 'Wild'), h('b', null, '25'),
        ),
      ),
      h('section.how-sec.fair', { 'data-testid': 'fair-play' },
        h('h2.sec', null, 'Fair play promise'),
        h('p', null, 'The bots can\'t see your cards, and they get no lucky draws. Everyone plays from the same fair shuffle by the same rules. After any round, tap the eye button to see every hand and check for yourself.'),
      ),
      h('button.btn.secondary.wide', {
        'data-testid': 'replay-tutorial',
        onclick: () => {
          app.save.tutorial = { done: false, seen: [] };
          persist();
          noteToast('Tips will show at your next match with Pip.');
        },
      }, 'Replay tutorial'),
    ),
  );
  document.getElementById('overlays')!.append(screen);
  void animate(screen, [{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], { ms: 320, ease: SOFT, fill: 'backwards' });
}
