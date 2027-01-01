// Play notes, as the player sees them: the one-time question, the Settings row, and what's shared.
import { app } from '../app.ts';
import { h } from '../dom.ts';
import { confirmSheet, noteToast, openSheet, sheetOpen } from '../overlays.ts';
import { answered, forgetShared, sharing, sharingDetails, startSharing, stopSharing } from '../playlog.ts';

/** The question, in the owner's approved words. Closing it any way but Yes means no. */
export function askToShare(then: () => void = () => {}): void {
  let yes = false;
  const answer = (v: boolean) => () => { yes = v; void sheet.close(); };
  const sheet = openSheet(h('div', { 'data-testid': 'share-ask' },
    h('p.sheet-text', null, 'May the game send notes about how you play? They cover who you played, how each match went, and your progress so far. They help make the game better.'),
    h('p.sheet-text', null, 'No name, no email, no location. You can stop any time in Settings.'),
    h('div.sheet-actions', null,
      h('button.btn.secondary', { 'data-testid': 'share-yes', onclick: answer(true) }, 'Yes, share'),
      h('button.btn.secondary', { 'data-testid': 'share-no', onclick: answer(false) }, 'No thanks'),
    ),
  ), {
    title: 'Help the garden grow?',
    onClose: () => {
      if (yes) startSharing();
      else stopSharing();
      then();
    },
  });
}

/** Something already has her attention: a sheet, a full-screen card, or a story scene. */
const taken = (): boolean => sheetOpen() || document.querySelector('.overlay-screen, .scene-skip, .reveal-veil, .lift-banner') !== null;

/**
 * Asks once, on a map, after she has finished a match. A scene may be about to start as a map opens, so this waits for
 * the map to be free twice in a row before it asks.
 */
export function askOnMap(screen: HTMLElement): void {
  if (screen.dataset.screen !== 'journey' || app.save.stats.played === 0 || answered()) return;
  let free = 0;
  const look = () => {
    if (app.current !== screen || answered()) return;
    free = taken() ? 0 : free + 1;
    if (free >= 2) askToShare();
    else setTimeout(look, 450);
  };
  setTimeout(look, 450);
}

/** The Settings row: Off and On, and the way to see and delete what's shared. */
export function sharingRow(row: (label: string, control: HTMLElement) => HTMLElement): HTMLElement {
  const box = h('div.seg', { 'data-testid': 'share-notes' });
  const draw = () => {
    const on = sharing();
    box.textContent = '';
    box.append(
      h('button.seg-btn', { class: on ? '' : 'on', 'data-value': 'false', onclick: () => { stopSharing(); draw(); } }, 'Off'),
      h('button.seg-btn', { class: on ? 'on' : '', 'data-value': 'true', onclick: () => { if (!sharing()) askToShare(draw); } }, 'On'),
      h('button.seg-btn', { 'data-testid': 'share-see', onclick: () => sharedSheet() }, "See what's shared"),
    );
  };
  draw();
  return row('Share play notes', box);
}

const SHARED = [
  'Each match you finish or forfeit: when, who you played, the rules, and your settings for hints and speed',
  'How it went: who won, the scores, your stars, and how long you played',
  'Each round: the phases, who went out, and your turns and points',
  'In either Tower: the floor, your hearts, and how each climb ends',
  'In the new Tower: its rule, cards and Guardian, your medallions and your petals',
  'Once, when you say yes: your stars, stats and past climbs',
];

function sharedSheet(): void {
  const body = h('div', { 'data-testid': 'share-sheet' });
  const draw = () => {
    const d = sharingDetails();
    body.textContent = '';
    body.append(
      d.code ? h('div.share-code', null, 'Your player code', h('b', { 'data-testid': 'player-code' }, d.code)) : '',
      h('h3.sec', null, d.on ? "What's shared" : "What's shared when this is on"),
      h('ul.share-list', null, SHARED.map((x) => h('li', null, x))),
      h('p.sheet-text', null, 'Never your name, email, location or anything you type. Notes are kept for one year.'),
      h('h3.sec', null, 'The latest note, exactly as sent'),
      d.last
        ? h('textarea.code-box.share-note', { readonly: 'readonly', 'data-testid': 'last-note', 'aria-label': 'The latest note' }, JSON.stringify(d.last))
        : h('p.sheet-text', { 'data-testid': 'no-note' }, 'Nothing to show yet.'),
    );
    if (d.deleting) body.append(h('p.sheet-text', { 'data-testid': 'delete-waiting' }, "Your shared notes will be deleted when you're next online."));
    else if (d.sent) body.append(h('button.btn.ghost.wide', { 'data-testid': 'delete-shared', onclick: () => remove() }, "Delete what I've shared"));
  };
  const remove = () => confirmSheet("Delete what you've shared?", 'Every play note from this phone will be erased. Your progress in the game stays.', 'Delete', () => {
    void forgetShared().then((done) => {
      draw();
      noteToast(done ? 'Your shared notes are deleted.' : "They'll be deleted when you're online.");
    });
  });
  draw();
  openSheet(body, { title: 'Your play notes', className: 'tall' });
}
