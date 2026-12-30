/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AccessNode } from '@kgx/host';
import type { ProgramTree } from '@kgx/desktop';
import { DBusConnection, Variant } from '@kgx/platform-desktop';
import { fields, number, plain, Service, text, texts } from '../bus.js';
import { nodeOf, STATE, stateIn } from './told.js';

const FACE = 'org.a11y.atspi.';
const ROOT = '/org/a11y/atspi/accessible/root';
const REGISTRY = 'org.a11y.atspi.Registry';
const STATUS = ['/org/a11y/bus', 'org.a11y.Status'] as const;
/** A program that answers no sooner is busy; the reader goes on without it. */
const PATIENCE = 2_000;
/** Longer lists than this nobody hears to their end, and they would hold the program up. */
const MOST = 1_500;
const DEEPEST = 60;
const MOST_TEXT = 5_000;
/** Changes come in bursts. Some programs tell of none, so it looks by itself now and then. */
const SETTLED = 80;
const LOOK_AGAIN = 2_500;
const EVENTS = [
  [
    'Object',
    [
      'StateChanged',
      'ChildrenChanged',
      'PropertyChange',
      'TextChanged',
      'VisibleDataChanged',
      'SelectionChanged',
    ],
  ],
  ['Window', ['Activate', 'Create']],
  ['Focus', ['Focus']],
] as const;
const WINDOW = 1;
const ANYWHERE = 6;

interface Place {
  readonly name: string;
  readonly path: string;
}
interface Seen {
  readonly tree: AccessNode;
  readonly places: ReadonlyMap<string, Place>;
  readonly acts: ReadonlySet<string>;
  readonly slides: ReadonlySet<string>;
  readonly focused: string | null;
}
/** The window of another program that has the keyboard. */
export interface Front {
  readonly id: number;
  readonly title: string;
}

/** Addresses of things come as pairs of a name on the bus and a path. */
const placesIn = (value: unknown): readonly Place[] =>
  (Array.isArray(value) ? value : []).flatMap((pair: unknown) => {
    const [name, path] = Array.isArray(pair) ? pair.map(text) : [];
    return name && path && !path.endsWith('/null') ? [{ name, path }] : [];
  });
const numbers = (value: unknown): readonly number[] =>
  Array.isArray(value) ? value.map(number) : [];

/** Reads the windows of programs through AT-SPI, with which toolkits tell of themselves on Linux. */
export class AtspiPrograms implements ProgramTree {
  private bus: DBusConnection | null = null;
  private seen: Seen | null = null;
  private window: number | null = null;
  private stops: (() => void)[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Counts starts and stops, so that what comes late from before is not taken in. */
  private turn = 0;
  private reading = false;
  private again = false;

  constructor(
    private readonly session: DBusConnection,
    private readonly front: () => Front | null,
    private readonly report: (error: unknown) => void,
    private readonly connect: (address: string) => Promise<DBusConnection> = (address) =>
      DBusConnection.session({ DBUS_SESSION_BUS_ADDRESS: address }),
  ) {}

  readonly start = (): (() => void) => {
    this.turn += 1;
    const turn = this.turn;
    void this.open(turn).catch(this.report);
    return () => {
      if (this.turn !== turn) return;
      this.turn += 1;
      clearTimeout(this.timer);
      for (const stop of this.stops.splice(0).toReversed()) stop();
      this.bus?.close();
      this.bus = null;
      this.seen = null;
      this.window = null;
      this.reading = false;
    };
  };

  private async open(turn: number): Promise<void> {
    const status = new Service(this.session, 'org.a11y.Bus');
    const [address] = await status.call(STATUS[0], 'org.a11y.Bus.GetAddress');
    // Toolkits tell of themselves only while somebody listens. As it was, it is again later.
    const before = await status.properties(...STATUS);
    const bus = await this.connect(text(address));
    if (turn !== this.turn) return bus.close();
    this.bus = bus;
    const turned = (key: string, on: boolean): void =>
      void status.set(...STATUS, key, new Variant('b', on)).catch(this.report);
    for (const key of ['IsEnabled', 'ScreenReaderEnabled']) {
      if (before[key] === true) continue;
      turned(key, true);
      this.stops.push(() => turned(key, false));
    }
    const changed = (): void => this.soon(SETTLED);
    for (const [kind, members] of EVENTS) {
      for (const member of members)
        await bus.subscribe({ interface: `${FACE}Event.${kind}`, member }, changed);
    }
    const registry = new Service(bus, REGISTRY);
    for (const event of ['object:', 'window:', 'focus:']) {
      // Some toolkits tell of changes only when somebody has asked for them by name.
      await registry
        .call('/org/a11y/atspi/registry', `${REGISTRY}.RegisterEvent`, 's', [event], PATIENCE)
        .catch(this.report);
    }
    if (turn === this.turn) this.soon(0);
  }

  private soon(after: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.look(), after);
  }

  /** Reads the window in front anew, one time after another. */
  private async look(): Promise<void> {
    const { turn, bus } = this;
    if (!bus) return;
    if (this.reading) {
      this.again = true;
      return;
    }
    this.reading = true;
    this.again = false;
    const front = this.front();
    try {
      const seen = front && (await new Reading(bus).window(front.title));
      if (turn !== this.turn) return;
      this.seen = seen;
      this.window = front?.id ?? null;
    } catch (error) {
      if (turn === this.turn) this.report(error);
    } finally {
      if (turn === this.turn) {
        this.reading = false;
        this.soon(this.again ? SETTLED : LOOK_AGAIN);
      }
    }
  }

  /** What was read last of the window that is in front now. */
  private get now(): Seen | null {
    const front = this.front();
    if (!front) return null;
    if (front.id === this.window) return this.seen;
    if (this.bus && !this.reading) this.soon(0);
    return null;
  }

  readonly read = (): AccessNode | null => this.now?.tree ?? null;
  readonly focused = (): string | null => this.now?.focused ?? null;

  private tell(id: string, member: string, signature = '', body: readonly unknown[] = []): boolean {
    const place = this.seen?.places.get(id);
    if (!place || !this.bus) return false;
    new Service(this.bus, place.name)
      .call(place.path, FACE + member, signature, body, PATIENCE)
      .then(() => this.soon(SETTLED))
      .catch(this.report);
    return true;
  }

  readonly focus = (id: string): void => void this.tell(id, 'Component.GrabFocus');
  readonly press = (id: string): boolean =>
    this.seen?.acts.has(id) === true && this.tell(id, 'Action.DoAction', 'i', [0]);
  readonly reveal = (id: string): void => void this.tell(id, 'Component.ScrollTo', 'u', [ANYWHERE]);
  readonly adjust = (id: string, by: 1 | -1): boolean => {
    const { bus, seen } = this;
    const place = seen?.places.get(id);
    if (!bus || !place || !seen?.slides.has(id)) return false;
    const service = new Service(bus, place.name);
    const face = `${FACE}Value`;
    const move = async (): Promise<void> => {
      const told = await service.properties(place.path, face);
      const [least, most] = [number(told['MinimumValue']), number(told['MaximumValue'])];
      const step = number(told['MinimumIncrement']) || (most - least) / 20;
      const next = Math.min(most, Math.max(least, number(told['CurrentValue']) + by * step));
      await service.set(place.path, face, 'CurrentValue', new Variant('d', next));
      this.soon(SETTLED);
    };
    void move().catch(this.report);
    return true;
  };
}

/** One look at a window. */
class Reading {
  private readonly places = new Map<string, Place>();
  private readonly acts = new Set<string>();
  private readonly slides = new Set<string>();
  private focused: string | null = null;

  constructor(private readonly bus: DBusConnection) {}

  private async ask(
    { name, path }: Place,
    member: string,
    signature = '',
    body: readonly unknown[] = [],
  ): Promise<unknown> {
    const at = member.lastIndexOf('.');
    const [answer] = await this.bus.call({
      destination: name,
      path,
      interface: FACE + member.slice(0, at),
      member: member.slice(at + 1),
      signature,
      body,
      timeoutMs: PATIENCE,
    });
    return plain(answer);
  }
  /** Things go away while they are asked, and programs leave out what they do not have. */
  private maybe(place: Place, member: string, signature = '', body: readonly unknown[] = []) {
    return this.ask(place, member, signature, body).catch(() => undefined);
  }
  private async inside(place: Place): Promise<readonly Place[]> {
    return placesIn(await this.maybe(place, 'Accessible.GetChildren'));
  }
  private async nameOf({ name, path }: Place): Promise<string> {
    const service = new Service(this.bus, name);
    const told = await service.properties(path, `${FACE}Accessible`).catch(() => fields(null));
    return text(told['Name']);
  }

  async window(title: string): Promise<Seen | null> {
    const programs = await this.inside({ name: REGISTRY, path: ROOT });
    const windows = (await Promise.all(programs.map((one) => this.inside(one)))).flat();
    const told = await Promise.all(
      windows.map(async (place) => ({
        place,
        name: await this.nameOf(place),
        active: stateIn(numbers(await this.maybe(place, 'Accessible.GetState')), STATE.active),
      })),
    );
    // Two windows may have one title, and a program may call its window by another name here.
    const found =
      told.find(({ name, active }) => active && name === title) ??
      told.find(({ name }) => name === title && title !== '') ??
      told.find(({ active }) => active);
    const tree = found && (await this.node(found.place, 0));
    if (!tree) return null;
    const { places, acts, slides, focused } = this;
    return { tree, places, acts, slides, focused };
  }

  private async node(place: Place, depth: number): Promise<AccessNode | null> {
    const id = place.name + place.path;
    if (this.places.has(id) || this.places.size >= MOST || depth > DEEPEST) return null;
    this.places.set(id, place);
    const [role, state, name, faces] = await Promise.all([
      this.maybe(place, 'Accessible.GetRoleName').then(text),
      this.maybe(place, 'Accessible.GetState').then(numbers),
      this.nameOf(place),
      this.maybe(place, 'Accessible.GetInterfaces').then(texts),
    ]);
    if (depth > 0 && !stateIn(state, STATE.showing)) return null;
    const has = (face: string): boolean => faces.includes(FACE + face);
    if (stateIn(state, STATE.focused)) this.focused = id;
    if (has('Action')) this.acts.add(id);
    const [extents, written, value, children] = await Promise.all([
      has('Component') ? this.maybe(place, 'Component.GetExtents', 'u', [WINDOW]) : undefined,
      // What is typed into a field for a password is never read.
      has('Text') && role !== 'password text'
        ? this.maybe(place, 'Text.GetText', 'ii', [0, MOST_TEXT])
        : undefined,
      has('Value') ? this.valueOf(place, id) : undefined,
      this.inside(place),
    ]);
    const nodes: AccessNode[] = [];
    // One after another, so that a long list is cut at its end and not everywhere.
    for (const child of children) {
      const node = await this.node(child, depth + 1);
      if (node) nodes.push(node);
    }
    const [x = 0, y = 0, width = 0, height = 0] = numbers(extents);
    return nodeOf({
      id,
      role,
      name,
      states: state,
      ...(written === undefined ? {} : { text: text(written) }),
      ...(value === undefined ? {} : { value }),
      acts: this.acts.has(id),
      box: { x, y, width, height },
      children: nodes,
    });
  }

  private async valueOf({ name, path }: Place, id: string): Promise<number | undefined> {
    const told = await new Service(this.bus, name)
      .properties(path, `${FACE}Value`)
      .catch(() => fields(null));
    if (typeof told['CurrentValue'] !== 'number') return undefined;
    this.slides.add(id);
    return Math.round(told['CurrentValue'] * 100) / 100;
  }
}
