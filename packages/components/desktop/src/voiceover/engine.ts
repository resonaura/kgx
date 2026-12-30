/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AccessNode, AccessTree } from '@kgx/host';
import { createValue } from '../core/value.js';
import { isCommand, keysFor } from './commands.js';
import { commandList, moveIn, rotorLists, type OpenLists } from './lists.js';
import { NewsDesk, typedWords } from './news.js';
import {
  areasOf,
  itemAt,
  itemsOf,
  nodeWith,
  rotorItems,
  type Area,
  type AreaKind,
  type Item,
} from './read/walk.js';
import { runCommand } from './run.js';
import {
  settingsFor,
  type RotorKind,
  type VoiceOverSettings,
  type VoiceOverStore,
} from './settings.js';
import type { Cue } from './speak/cues.js';
import { Teller, type TellerHost } from './speak/teller.js';
import { itemWords } from './speak/words.js';

export interface VoiceOverHost extends TellerHost {
  readonly tree: () => AccessTree | null;
  readonly open: (app: string) => void;
  readonly now: () => Date;
}

export interface VoiceOverState {
  readonly item: Item | null;
  readonly area: { readonly kind: AreaKind; readonly name: string } | null;
  readonly lists: OpenLists | null;
  /** Something is being written, so that plain keys belong to it. */
  readonly writing: boolean;
  /** The list that Quick Nav goes through with the arrows up and down. */
  readonly rotor: RotorKind;
}

const RESTING = 300;
/** After something was pressed, for what follows from it. */
const SOON = 90;
const NOWHERE: VoiceOverState = {
  item: null,
  area: null,
  lists: null,
  writing: false,
  rotor: 'headings',
};

const same = (a: Item | null, b: Item | null): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Goes over the screen for a person who does not see it, and says what is there. */
export class VoiceOver {
  readonly state = createValue<VoiceOverState>(NOWHERE);
  readonly teller: Teller;
  private readonly news = new NewsDesk();
  areas: readonly Area[] = [];
  items: readonly Item[] = [];
  /** The part of the screen that the cursor is in. */
  areaId: string | null = null;
  private frontId: string | null = null;
  /** The groups that were entered, one in the other. */
  private entered: readonly string[] = [];
  private focused: string | null = null;
  private written: { readonly id: string; readonly value: string } | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running = false;

  constructor(
    readonly store: VoiceOverStore,
    readonly host: VoiceOverHost,
  ) {
    this.teller = new Teller(host, () => this.settings);
  }

  /** With what the activity of the program in front changes. */
  get settings(): VoiceOverSettings {
    return settingsFor(this.store.state(), this.host.front().app);
  }

  get keys(): ReadonlyMap<string, string> {
    const { quick, commander, keys } = this.settings;
    const { writing, lists } = this.state.state();
    return keysFor({ quick, writing, list: lists !== null, own: commander ? keys : [] });
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.focused = this.host.tree()?.focused() ?? null;
    const t = this.host.words();
    this.cue('on');
    this.teller.say(this.settings.greeting.trim() || t('Welcome to VoiceOver.'), true);
    this.look(false);
  }

  /** Something that is not on the screen, as a shortcut asks for it. */
  readonly announce = (text: string): void => this.teller.say(text, false);

  /** `told` says goodbye; a system that ends does not. */
  stop(told = true): void {
    if (!this.running) return;
    this.running = false;
    clearTimeout(this.timer);
    this.teller.voice.stop();
    this.news.forget();
    this.areaId = null;
    this.frontId = null;
    this.entered = [];
    this.areas = [];
    this.items = [];
    this.written = null;
    this.teller.greeted = false;
    this.state.set(() => NOWHERE);
    if (!told) return;
    this.cue('off');
    this.teller.say(this.host.words()('VoiceOver is off.'), true);
  }

  /** Looks at the screen again soon, for something was done. */
  soon(): void {
    if (!this.running) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.look(false), SOON);
  }

  private look(quiet: boolean): void {
    clearTimeout(this.timer);
    if (!this.running) return;
    const began = performance.now();
    try {
      this.read(quiet);
    } catch (error) {
      this.host.report(error);
    }
    // A screen that takes long to read is read less often, so that the rest of it goes on.
    const took = performance.now() - began;
    this.timer = setTimeout(() => this.look(false), Math.max(RESTING, took * 8));
  }

  private read(quiet: boolean): void {
    const tree = this.host.tree();
    const root = tree?.read();
    if (!tree || !root) return;
    this.areas = areasOf(root, this.host.front().window);
    const [front] = this.areas;
    if (!front) return;
    const fresh = front.id !== this.frontId;
    this.frontId = front.id;
    const mine = this.areas.find(({ id }) => id === this.areaId);
    const area = fresh || !mine ? front : mine;
    const moved = area.id !== this.areaId;
    this.areaId = area.id;
    if (moved) this.entered = [];
    this.items = this.inside(area);
    this.focus(tree, root, area, moved, quiet);
    const { live, news } = this.settings;
    const told = this.news.read(root, news);
    if (!live) return;
    for (const { text, now } of told) {
      this.cue('news');
      this.teller.say(text, now && !this.teller.voice.speaking);
    }
  }

  private inside(area: Area): readonly Item[] {
    const { grouping } = this.settings;
    for (let at = this.entered.length - 1; at >= 0; at -= 1) {
      const group = nodeWith(area.node, this.entered[at] ?? '');
      if (!group) continue;
      this.entered = this.entered.slice(0, at + 1);
      return itemsOf(group, grouping);
    }
    this.entered = [];
    return itemsOf(area.node, grouping, area.without);
  }

  /** Where the cursor is now, after the keyboard or the screen may have changed. */
  private focus(
    tree: AccessTree,
    root: AccessNode,
    area: Area,
    moved: boolean,
    quiet: boolean,
  ): void {
    const was = this.state.state().item;
    const focused = tree.focused();
    const jumped = focused !== this.focused;
    this.focused = focused;
    const field = focused === null ? undefined : nodeWith(root, focused);
    const writing = /^(?:textbox|searchbox|spinbutton|combobox)$/.test(field?.role ?? '');
    this.type(writing ? field : undefined);
    const holder = jumped || moved ? this.items.find(({ id }) => id === focused) : undefined;
    const follows = this.settings.followsFocus && holder !== undefined;
    const kept = this.items.find(({ id }) => id === was?.id);
    const item = (follows ? holder : undefined) ?? kept ?? this.near(was) ?? null;
    this.show(item, area, writing);
    if (quiet) return;
    if (moved) this.teller.area(area, this.items, item);
    else if (item && was && item.id === was.id) this.teller.change(was, item);
    else if (item && item.id !== was?.id) this.teller.item(item, was, false, this.items);
  }

  /** What was gone to is no more: the thing that is closest to its place takes over. */
  private near(was: Item | null): Item | undefined {
    if (!was?.box) return this.items[0];
    const { x, y } = was.box;
    let found: Item | undefined;
    let least = Infinity;
    for (const item of this.items) {
      if (!item.box) continue;
      const far = Math.hypot(item.box.x - x, item.box.y - y);
      if (far < least) [found, least] = [item, far];
    }
    return found ?? this.items[0];
  }

  private show(item: Item | null, area: Area, writing: boolean): void {
    this.state.set((state) => {
      const place = { kind: area.kind, name: area.name };
      const still =
        state.area?.kind === place.kind && state.area.name === place.name ? state.area : place;
      if (same(state.item, item) && state.writing === writing && still === state.area) return state;
      return { ...state, item: same(state.item, item) ? state.item : item, area: still, writing };
    });
  }

  private type(field: AccessNode | undefined): void {
    const { written } = this;
    const value = field?.states.secret ? undefined : field?.value;
    this.written = field && value !== undefined ? { id: field.id, value } : null;
    if (!written || !this.written || written.id !== this.written.id) return;
    const said = typedWords(
      written.value,
      this.written.value,
      this.settings.text,
      this.host.words(),
    );
    if (said !== null) this.teller.say(said, true);
  }

  /** The cursor goes to it, and the keyboard with it where it can. */
  go(item: Item, cue: Cue = 'move', told = true): void {
    const was = this.state.state().item;
    const tree = this.host.tree();
    tree?.reveal(item.id);
    this.state.set((state) => ({ ...state, item }));
    this.cue(cue);
    if (told) this.teller.item(item, was, true, this.items);
    if (this.settings.takesFocus && item.focuses) {
      tree?.focus(item.id);
      this.focused = tree?.focused() ?? null;
    }
    this.soon();
  }

  private cue(cue: Cue): void {
    this.teller.cue(cue, this.state.state().item?.box);
  }

  step(by: number): void {
    const { item } = this.state.state();
    const at = this.items.findIndex(({ id }) => id === item?.id);
    const next = this.items[at < 0 ? 0 : at + by];
    if (next) return this.go(next);
    this.cue('edge');
    if (item) this.teller.item(item, item, true, this.items);
  }

  /** What the pointer is on, for a cursor that goes with it. */
  point(x: number, y: number, told = true): void {
    if (!this.running) return;
    const item = itemAt(this.items, x, y);
    if (item && item.id !== this.state.state().item?.id) this.go(item, 'move', told);
  }

  toArea(area: Area | undefined): void {
    if (!area) return this.cue('no');
    this.areaId = area.id;
    this.entered = [];
    this.items = this.inside(area);
    const item = this.items[0] ?? null;
    this.show(item, area, false);
    this.teller.area(area, this.items, item);
  }

  press(): void {
    const { item } = this.state.state();
    const tree = this.host.tree();
    if (!item || !tree) return;
    if (item.states.disabled) {
      this.cue('no');
      return this.teller.say(this.host.words()('dimmed'), true);
    }
    if (item.holds !== undefined) return this.enter();
    if (item.focuses) tree.focus(item.id);
    const heard = item.kind === 'field' ? true : tree.press(item.id);
    this.focused = tree.focused();
    this.cue(heard ? 'press' : 'no');
    this.soon();
  }

  enter(): void {
    const { item } = this.state.state();
    if (item?.holds === undefined) return this.cue('edge');
    this.entered = [...this.entered, item.id];
    const area = this.areas.find(({ id }) => id === this.areaId);
    if (!area) return;
    this.items = this.inside(area);
    const [first] = this.items;
    if (first) this.go(first, 'enter');
  }

  leave(): void {
    const group = this.entered.at(-1);
    const area = this.areas.find(({ id }) => id === this.areaId);
    if (group === undefined || !area) return this.cue('edge');
    this.entered = this.entered.slice(0, -1);
    this.items = this.inside(area);
    const item = this.items.find(({ id }) => id === group) ?? this.items[0];
    if (item) this.go(item, 'leave');
  }

  adjust(by: 1 | -1): void {
    const { item } = this.state.state();
    const heard = item?.kind === 'slider' && this.host.tree()?.adjust(item.id, by);
    if (!heard) this.cue('edge');
    this.soon();
  }

  /** The next thing of the kind that the rotor is set to. */
  along(by: 1 | -1): void {
    const area = this.areas.find(({ id }) => id === this.areaId);
    if (!area) return;
    const { rotor, item } = this.state.state();
    const wanted = rotorItems(area, rotor);
    const order = itemsOf(area.node, 'ignore', area.without).map(({ id }) => id);
    const at = order.indexOf(item?.id ?? '');
    const next =
      by > 0
        ? wanted.find(({ id }) => order.indexOf(id) > at)
        : wanted.findLast(({ id }) => order.indexOf(id) < at);
    if (next) this.go(this.items.find(({ id }) => id === next.id) ?? next);
    else this.cue('edge');
  }

  openLists(commands: boolean): void {
    const area = this.areas.find(({ id }) => id === this.areaId);
    const t = this.host.words();
    const lists = commands
      ? [commandList(t, (command) => runCommand(this, command))]
      : area
        ? rotorLists(area, this.settings.rotor, t, (item) =>
            this.go(this.items.find(({ id }) => id === item.id) ?? item),
          )
        : [];
    if (lists.length === 0) {
      this.cue('no');
      return this.teller.say(t('There is nothing here.'), true);
    }
    const list = Math.max(
      0,
      lists.findIndex(({ id }) => id === this.state.state().rotor),
    );
    this.state.set((state) => ({ ...state, lists: { lists, list, row: 0 } }));
    this.cue('enter');
    this.tellRow(true);
  }

  private tellRow(list: boolean): void {
    const open = this.state.state().lists;
    const shown = open?.lists[open.list];
    const row = shown?.rows[open?.row ?? 0];
    if (!open || !shown || !row) return;
    const t = this.host.words();
    const place = t('{number} of {count}', { number: open.row + 1, count: shown.rows.length });
    this.teller.say([...(list ? [shown.title] : []), row.label, place].join(', '), true);
  }

  /** A key of an open list. */
  list(way: string, row?: number): void {
    const open = this.state.state().lists;
    if (!open) return;
    if (way === 'close' || way === 'go') {
      const chosen = open.lists[open.list];
      const run = chosen?.rows[row ?? open.row]?.run;
      const rotor = this.settings.rotor.find((kind) => kind === chosen?.id);
      this.state.set((state) => ({ ...state, lists: null, ...(rotor ? { rotor } : {}) }));
      this.cue('leave');
      this.teller.voice.stop();
      if (way === 'go') run?.();
      return;
    }
    const next = moveIn(open, way);
    this.state.set((state) => ({ ...state, lists: next }));
    this.cue('move');
    this.tellRow(next.list !== open.list);
  }

  readAll(): void {
    const from = this.items.findIndex(({ id }) => id === this.state.state().item?.id);
    const t = this.host.words();
    this.teller.voice.stop();
    for (const item of this.items.slice(Math.max(0, from))) {
      this.teller.say(itemWords(item, t, 'medium').join(', '), false, () =>
        this.go(item, 'move', false),
      );
    }
  }

  /** A command, a program as `app:notes`, or a key of an open list as `list:up`. */
  hear(does: string): void {
    if (!this.running) return;
    if (does.startsWith('list:')) return this.list(does.slice(5));
    if (does.startsWith('app:')) return this.host.open(does.slice(4));
    if (!isCommand(does)) return;
    if (this.state.state().lists) this.state.set((state) => ({ ...state, lists: null }));
    runCommand(this, does);
  }
}
