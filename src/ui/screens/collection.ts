// Collection: card backs, tablecloths, music and Charms.
import { CHARMS, COVE_CHARMS, GLADE_CHARMS, UNLOCKABLES, requirementText, type Unlockable, type UnlockType } from '../../content.ts';
import { coveOpen, gladeOpen, isUnlocked } from '../../meta/progress.ts';
import { app, persist } from '../app.ts';
import { backEl, icon } from '../art.ts';
import { playMusic } from '../audio/audio.ts';
import { clear, h } from '../dom.ts';
import { openSheet } from '../overlays.ts';
import { bottomNav, equippedMusic } from './journey.ts';

/** The picture of an unlockable item. */
export function itemPreview(u: Unlockable): HTMLElement {
  if (u.type === 'back') return backEl(u.id);
  if (u.type === 'cloth') return h(`div.swatch.c-${u.id}`, null, h('i.swatch-stitch'));
  if (u.type === 'music') return h('div.music-disc', { html: icon('sparkle') });
  return h('div.mode-badge', { html: icon('cards') });
}

const TABS: { id: UnlockType | 'charms'; label: string }[] = [
  { id: 'back', label: 'Card Backs' },
  { id: 'cloth', label: 'Tablecloths' },
  { id: 'music', label: 'Music' },
  { id: 'charms', label: 'Charms' },
];

/** Rewards from the Moonlit Glade. They get their own heading, once the Glade is open. */
const fromGlade = (u: Unlockable) => u.req.kind === 'glade' || u.req.kind === 'gladeStars';
/** And from Mermaid Cove. */
const fromCove = (u: Unlockable) => u.req.kind === 'cove' || u.req.kind === 'coveStars';
/** And from Sable's stall, once she has been up the Tower. */
const fromStall = (u: Unlockable) => u.req.kind === 'stall';

export function collectionScreen(): HTMLElement {
  let tab: UnlockType | 'charms' = 'back';
  const tabs = h('div.seg.tabs', { role: 'tablist' });
  const body = h('div.page-scroll');

  const equippedKey = (type: UnlockType) => (type === 'back' ? 'back' : type === 'cloth' ? 'cloth' : 'music') as 'back' | 'cloth' | 'music';

  const draw = () => {
    clear(tabs);
    for (const t of TABS) {
      tabs.append(h('button.seg-btn', { class: tab === t.id ? 'on' : '', role: 'tab', 'aria-selected': tab === t.id ? 'true' : 'false', 'data-testid': `tab-${t.id}`, onclick: () => { tab = t.id; draw(); } }, t.label));
    }
    clear(body);
    const glade = gladeOpen(app.save);
    const cove = coveOpen(app.save);
    if (tab === 'charms') {
      const charmGrid = (list: typeof CHARMS, testid: string) => {
        const grid = h('div.charm-grid', { 'data-testid': testid });
        for (const c of list) {
          const earned = app.save.charms.includes(c.id);
          grid.append(h('div.charm-item', { class: earned ? 'earned' : '', 'data-charm': c.id, 'data-earned': earned ? '1' : '0' },
            h('span.pendant', { html: icon(earned ? 'sparkle' : 'lock') }),
            h('b', null, c.name),
            h('small', null, c.text),
          ));
        }
        return grid;
      };
      body.append(charmGrid(CHARMS.filter((c) => !GLADE_CHARMS.includes(c.id) && !COVE_CHARMS.includes(c.id)), 'charm-grid'));
      if (glade) body.append(h('h2.sec.glade-sec', null, 'Moonlit Glade'), charmGrid(CHARMS.filter((c) => GLADE_CHARMS.includes(c.id)), 'charm-grid-glade'));
      if (cove) body.append(h('h2.sec.glade-sec', null, 'Mermaid Cove'), charmGrid(CHARMS.filter((c) => COVE_CHARMS.includes(c.id)), 'charm-grid-cove'));
      return;
    }
    const items = UNLOCKABLES.filter((x) => x.type === tab);
    body.append(itemGrid(items.filter((u) => !fromGlade(u) && !fromCove(u) && !fromStall(u))));
    const gladeItems = items.filter(fromGlade);
    if (glade && gladeItems.length > 0) body.append(h('h2.sec.glade-sec', null, 'Moonlit Glade'), itemGrid(gladeItems));
    const coveItems = items.filter(fromCove);
    if (cove && coveItems.length > 0) body.append(h('h2.sec.glade-sec', null, 'Mermaid Cove'), itemGrid(coveItems));
    const stallItems = items.filter(fromStall);
    if (app.save.ascent && stallItems.length > 0) body.append(h('h2.sec.glade-sec', null, 'The Tower'), itemGrid(stallItems));
  };

  const itemGrid = (list: Unlockable[]): HTMLElement => {
    const grid = h('div.item-grid');
    for (const u of list) {
      const open = isUnlocked(app.save, u.id);
      const key = equippedKey(u.type);
      const equipped = app.save.equipped[key] === u.id;
      const item = h('button.item', {
        class: `${open ? '' : 'locked'} ${equipped ? 'equipped' : ''}`,
        'data-testid': `item-${u.id}`, 'data-unlocked': open ? '1' : '0',
        'aria-label': open ? `${u.name}${equipped ? ', equipped' : ''}` : `${u.name}, locked. ${requirementText(u.req)}`,
      },
        h('div.item-art', null, open ? itemPreview(u) : h('div.silhouette', { html: icon('lock') })),
        h('b', null, u.name),
        open ? null : h('small', null, requirementText(u.req)),
        equipped ? h('i.tick', { html: icon('check') }) : null,
      );
      if (open) item.addEventListener('click', () => preview(u, draw));
      grid.append(item);
    }
    return grid;
  };
  draw();

  return h('div.screen.page-screen', { 'data-screen': 'collection' },
    h('div.page-top', null, h('h1.game-title', null, 'Collection')),
    tabs,
    body,
    bottomNav('collection'),
  );
}

function preview(u: Unlockable, redraw: () => void): void {
  const key = (u.type === 'back' ? 'back' : u.type === 'cloth' ? 'cloth' : 'music') as 'back' | 'cloth' | 'music';
  const equipped = app.save.equipped[key] === u.id;
  if (u.type === 'music') playMusic(equippedMusic(u.id));
  const sheet = openSheet([
    h('div.preview-large', null, itemPreview(u)),
    h('button.btn.primary.begin', {
      'data-testid': 'equip',
      disabled: equipped,
      onclick: () => {
        app.save.equipped[key] = u.id;
        persist();
        redraw();
        void sheet.close();
      },
    }, equipped ? 'Equipped' : 'Equip'),
  ], { title: u.name, onClose: () => { if (u.type === 'music') playMusic('map'); } });
}
