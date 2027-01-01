// The small pieces the new Tower's screens share: its pictures, petals, medallions, the path, and the sheets that
// explain each of them.
import { BOTS } from '../../content.ts';
import type { MedallionId, Packet } from '../../engine/types.ts';
import { ascentOf, type AscentClimb } from '../../meta/save.ts';
import { GUARDIANS, MEDALLIONS, MEDALLION_LIMIT, PACKET_INFO, RULE_SETS, type GuardianId, type RuleSetId } from '../../meta/ascent-data.ts';
import { MEDALLION_FLOORS, SET_FLOORS, setOf, stepOf } from '../../meta/ascent.ts';
import { app, persist } from '../app.ts';
import { icon, portraitEl } from '../art.ts';
import { h } from '../dom.ts';
import { openSheet, type Sheet } from '../overlays.ts';

/** One of the new Tower's pictures (public/ascent/art). */
export function picture(name: string, cls = ''): HTMLImageElement {
  return h('img', { class: `asc-pic${cls ? ` ${cls}` : ''}`, src: pictureSrc(name), alt: '', draggable: 'false', decoding: 'async' });
}
export const pictureSrc = (name: string): string => `ascent/art/${name}.webp`;

/** The pictures decoded lately, held so the browser doesn't drop them before they're drawn. */
const held = new Map<string, HTMLImageElement>();
const HELD = 24;

/** Has a picture ready before it's needed. Never fails: a missing one only shows late. */
export async function ready(...names: string[]): Promise<void> {
  await Promise.all(names.map((n) => {
    const i = held.get(n) ?? new Image();
    held.delete(n);
    held.set(n, i);
    if (!i.src) i.src = pictureSrc(n);
    return i.decode().catch(() => undefined);
  }));
  for (const n of held.keys()) if (held.size > HELD) held.delete(n);
}

export const RULE_ICON: Record<RuleSetId, string> = { swap: 'swap', flower: 'flower', market: 'market', gift: 'gift' };
export const TRICK_ICON: Record<GuardianId, string> = { nightshade: 'moth', lunaria: 'wisp', marisol: 'wave', marigold: 'prize', hoot: 'book', pip: 'cocoa' };
export const PACKET_ICON: Record<Packet, string> = { reverse: 'turn', twin: 'twin', seedling: 'sprout', magpie: 'magpie' };

/** True the first time something needs explaining, and never again. */
export function teachOnce(what: string): boolean {
  const a = ascentOf(app.save);
  if (a.taught.includes(what)) return false;
  a.taught.push(what);
  persist();
  return true;
}

export function petalsPill(count: number, testid = 'petals'): HTMLElement {
  return h('span.asc-petals', { 'data-testid': testid, 'data-petals': String(count), 'aria-label': `${count} petals`, html: `${icon('petal')}<b>${count}</b>` });
}

export function medalEl(id: MedallionId, cls = ''): HTMLElement {
  return h(`span.asc-medal${cls ? `.${cls}` : ''}`, { 'data-medal': id, 'aria-label': MEDALLIONS[id].name }, picture(`medal-${id}`));
}

/** Three places for medallions, filled or empty. */
export function medalRow(ids: readonly MedallionId[]): HTMLElement {
  return h('span.asc-medals', { 'data-count': String(ids.length) },
    ...Array.from({ length: MEDALLION_LIMIT }, (_, i) => (ids[i] ? medalEl(ids[i]) : h('span.asc-medal.empty'))));
}

/** A picture, a name and a line about it. */
export function infoRow(pic: HTMLElement, name: string, text: string, extra: HTMLElement | null = null): HTMLElement {
  return h('div.asc-row', null, pic, h('div.asc-row-text', null, h('b', null, name), h('p', null, text)), extra);
}

export function ruleSheet(rule: RuleSetId, floors: string): Sheet {
  return paperSheet(RULE_SETS[rule].name, [
    h('div.asc-rule-big', null, picture(`rule-${rule}`)),
    h('p.asc-say', { 'data-testid': 'rule-line' }, RULE_SETS[rule].line),
    h('p.asc-small', null, floors),
  ]);
}

export function medallionSheet(ids: readonly MedallionId[]): Sheet {
  return paperSheet('Your medallions', ids.length === 0
    ? [h('p.asc-say', null, 'You have none yet. Clear Floors 3, 6 and 9 of each ten to choose one. You can carry three.')]
    : [...ids.map((m) => infoRow(medalEl(m), MEDALLIONS[m].name, MEDALLIONS[m].text)), h('p.asc-small', null, 'They stay with you until this climb ends.')]);
}

export function paperSheet(title: string, content: (HTMLElement | null)[], opts: { dismissable?: boolean; onClose?: () => void; cls?: string } = {}): Sheet {
  const sheet = openSheet(h('div.asc-sheet-body', null, content), { title, className: `asc-sheet${opts.cls ? `.${opts.cls}` : ''}`, dismissable: opts.dismissable, onClose: opts.onClose });
  return sheet;
}

/* ---------- The path ---------- */

/** The ten floors of the set, all known from its first: how many opponents, the medallions, and the Guardian. */
export function pathStrip(climb: AscentClimb): HTMLElement {
  const here = stepOf(climb.floor);
  const nodes = climb.set.tables.map((table, i) => {
    const step = i + 1;
    const state = step < here ? 'done' : step === here ? 'here' : 'ahead';
    if (step === SET_FLOORS) {
      return h('span.asc-node.guardian', { class: state, 'data-step': String(step), 'data-testid': 'path-guardian' }, portraitEl(climb.set.guardian, 'small', 'neutral'), h('i.asc-crown', { html: icon('thorncrown') }));
    }
    const medal = MEDALLION_FLOORS.includes(step);
    return h('span.asc-node', { class: `${state}${medal ? ' medal' : ''}`, 'data-step': String(step), 'data-foes': String(table.length) },
      h('i.asc-stop', { html: state === 'done' ? icon('check') : '' }),
      h('span.asc-foes', null, ...table.map(() => h('i'))),
    );
  });
  const first = (setOf(climb.floor) - 1) * SET_FLOORS + 1;
  return h('button.asc-path', { 'data-testid': 'path', 'aria-label': `The path from Floor ${first} to Floor ${first + 9}. ${GUARDIANS[climb.set.guardian].title} waits at the top.`, onclick: () => pathSheet(climb) }, ...nodes);
}

/** The same path, spelled out from the Guardian down. */
export function pathSheet(climb: AscentClimb): Sheet {
  const here = stepOf(climb.floor);
  const first = (setOf(climb.floor) - 1) * SET_FLOORS + 1;
  const g = GUARDIANS[climb.set.guardian];
  const rows = climb.set.tables.map((table, i) => {
    const step = i + 1;
    const state = step < here ? 'done' : step === here ? 'here' : 'ahead';
    return h('div.asc-path-row', { class: state, 'data-step': String(step) },
      h('b', null, String(first + i)),
      h('span.asc-path-faces', null, ...table.map((b) => portraitEl(b, 'small', 'neutral'))),
      h('span.asc-path-names', null, table.map((b) => (b === climb.set.guardian && step === SET_FLOORS ? g.title : BOTS[b].name)).join(', ')),
      MEDALLION_FLOORS.includes(step) ? h('span.asc-path-medal', { html: icon('star'), 'aria-label': 'A medallion' }) : null,
      step === SET_FLOORS ? h('span.asc-path-medal', { html: icon('thorncrown'), 'aria-label': 'The Guardian' }) : null,
    );
  }).reverse();
  return paperSheet(`Floors ${first} to ${first + 9}`, [
    infoRow(h('span.asc-row-icon', { html: icon(TRICK_ICON[climb.set.guardian]) }), `${g.title}: ${g.trick}`, g.line),
    h('div.asc-path-list', { 'data-testid': 'path-list' }, rows),
    h('p.asc-small', { html: `${icon('star')} Clear this floor to choose a medallion.` }),
  ]);
}

/** The new cards in this climb's deck. */
export function packetLine(packets: readonly Packet[]): string {
  return packets.map((p) => `4 ${PACKET_INFO[p].plural}`).join(', ');
}
