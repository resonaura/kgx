/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { pathToFileURL } from 'node:url';
import { basename, dirname, join } from 'node:path';
import { Variant, type DBusConnection } from '@kgx/platform-desktop';
import { fields, number, plain, text, texts } from './bus.js';

/** The names under which `share/xdg-desktop-portal/portals` lists what this system answers. */
const FILES_NAME = 'org.freedesktop.impl.portal.desktop.yuzuos.files';
const LOOK_NAME = 'org.freedesktop.impl.portal.desktop.yuzuos.look';
const PATH = '/org/freedesktop/portal/desktop';
const REQUEST = 'org.freedesktop.impl.portal.Request';
const CHOOSER = 'org.freedesktop.impl.portal.FileChooser';
const SETTINGS = 'org.freedesktop.impl.portal.Settings';
const APPEARANCE = 'org.freedesktop.appearance';
const RESPONSE = { done: 0, cancelled: 1, failed: 2 } as const;

/** One rule of a filter: a pattern for names, or a kind of files. */
export interface FileRule {
  readonly by: 'name' | 'type';
  readonly value: string;
}
export interface PortalFilter {
  readonly name: string;
  readonly rules: readonly FileRule[];
}

/** What a program asks to choose. */
export interface ChooserRequest {
  readonly app: string;
  readonly title: string;
  readonly purpose: 'open' | 'folder' | 'save';
  readonly multiple: boolean;
  readonly folder?: string;
  readonly name?: string;
  readonly action?: string;
  readonly filters: readonly PortalFilter[];
  readonly filter: number;
}
export interface ChosenPaths {
  readonly paths: readonly string[];
  readonly filter?: number;
}

type Call = (args: readonly unknown[]) => Promise<readonly unknown[]>;
type Options = Readonly<Record<string, unknown>>;

/** Paths come as bytes with a zero at the end, since a name need not be a text. */
function pathIn(value: unknown): string | undefined {
  const bytes =
    value instanceof Uint8Array
      ? value
      : Array.isArray(value)
        ? Uint8Array.from(value.filter((one) => typeof one === 'number'))
        : null;
  const path = bytes ? new TextDecoder().decode(bytes).replace(/\0.*$/s, '') : text(value);
  return path === '' ? undefined : path;
}

function filterIn(value: unknown): PortalFilter | null {
  if (!Array.isArray(value) || !Array.isArray(value[1])) return null;
  const rules = value[1].flatMap((rule: unknown): FileRule[] =>
    Array.isArray(rule) && typeof rule[1] === 'string'
      ? [{ by: number(rule[0]) === 1 ? 'type' : 'name', value: rule[1] }]
      : [],
  );
  return { name: text(value[0]), rules };
}
const filterOut = ({ name, rules }: PortalFilter): Variant =>
  new Variant('(sa(us))', [name, rules.map(({ by, value }) => [by === 'type' ? 1 : 0, value])]);

/** The answers that a program has set before, since nobody is asked for others. */
const choicesIn = (value: unknown): readonly (readonly [string, string])[] =>
  Array.isArray(value)
    ? value.flatMap((choice: unknown): [string, string][] =>
        Array.isArray(choice) && typeof choice[0] === 'string' && typeof choice[3] === 'string'
          ? [[choice[0], choice[3]]]
          : [],
      )
    : [];

function requestOf(
  purpose: ChooserRequest['purpose'],
  app: string,
  title: string,
  options: Options,
): ChooserRequest {
  const listed = Array.isArray(options.filters)
    ? options.filters.flatMap((one: unknown) => filterIn(one) ?? [])
    : [];
  const current = filterIn(options.current_filter);
  const at = listed.findIndex(({ name }) => name === current?.name);
  const filters = listed.length === 0 && current ? [current] : listed;
  const file = pathIn(options.current_file);
  const folder = file === undefined ? pathIn(options.current_folder) : dirname(file);
  const name = file === undefined ? text(options.current_name) : basename(file);
  // A letter after `_` is the one for the keyboard.
  const action = text(options.accept_label).replace(/_(?=.)/g, '');
  return {
    app,
    title,
    purpose,
    multiple: options.multiple === true,
    filters,
    filter: Math.max(0, at),
    ...(folder?.startsWith('/') ? { folder } : {}),
    // A program proposes a name and not a place.
    ...(name === '' ? {} : { name: basename(name) }),
    ...(action === '' ? {} : { action }),
  };
}

export interface ChooserPortalOptions {
  readonly bus: DBusConnection;
  /** Shows the dialog. Null when the person cancels; it goes away when `signal` is aborted. */
  readonly ask: (request: ChooserRequest, signal: AbortSignal) => Promise<ChosenPaths | null>;
  readonly report: (message: string) => void;
}

/** The dialogs for files of every program that asks `xdg-desktop-portal` for one. */
export async function openChooserPortal({
  bus,
  ask,
  report,
}: ChooserPortalOptions): Promise<() => void> {
  /** `make` says what the chosen paths mean to who asks. */
  const answering =
    (
      purposeOf: (options: Options) => ChooserRequest['purpose'],
      make: (paths: readonly string[], options: Options) => readonly string[],
    ): Call =>
    async ([handle, app, , title, given]) => {
      const options = fields(plain(given));
      const request = requestOf(purposeOf(options), text(app), text(title), options);
      const stop = new AbortController();
      const unexport = bus.export(text(handle), {
        name: REQUEST,
        methods: {
          Close: {
            in: '',
            out: '',
            call: () => {
              stop.abort();
              return [];
            },
          },
        },
      });
      try {
        const chosen = await ask(request, stop.signal);
        if (!chosen || chosen.paths.length === 0) return [RESPONSE.cancelled, new Map()];
        const uris = make(chosen.paths, options).map((path) => pathToFileURL(path).href);
        const filter = request.filters[chosen.filter ?? -1];
        return [
          RESPONSE.done,
          new Map([
            ['uris', new Variant('as', uris)],
            ['choices', new Variant('a(ss)', choicesIn(options.choices))],
            ...(filter ? [['current_filter', filterOut(filter)] as const] : []),
            ...(request.purpose === 'save' ? [] : [['writable', new Variant('b', true)] as const]),
          ]),
        ];
      } catch (error) {
        report(`A dialog for files: ${String(error)}`);
        return [RESPONSE.failed, new Map()];
      } finally {
        unexport();
      }
    };
  const method = (call: Call) => ({ in: 'osssa{sv}', out: 'ua{sv}', call });
  const same = (paths: readonly string[]): readonly string[] => paths;
  const unexport = bus.export(PATH, {
    name: CHOOSER,
    methods: {
      OpenFile: method(
        answering(({ directory }) => (directory === true ? 'folder' : 'open'), same),
      ),
      SaveFile: method(answering(() => 'save', same)),
      // Many files go into one folder under the names they have.
      SaveFiles: method(
        answering(
          () => 'folder',
          ([folder = '/'], { files }) =>
            Array.isArray(files)
              ? files.flatMap((file: unknown) => {
                  const name = pathIn(file);
                  return name === undefined ? [] : [join(folder, basename(name))];
                })
              : [],
        ),
      ),
    },
  });
  if (await bus.requestName(FILES_NAME)) return unexport;
  unexport();
  throw new Error('Another program shows the dialogs for files.');
}

/** What other programs may know of the look of the desktop. */
export interface PortalLook {
  readonly dark: boolean;
  /** Red, green and blue from 0 to 1. */
  readonly accent: readonly [number, number, number];
}
export interface LookPortalOptions {
  readonly bus: DBusConnection;
  readonly state: () => PortalLook;
  readonly subscribe: (listener: () => void) => () => void;
}

/** Tells every program whether the desktop is dark, and its accent. */
export async function openLookPortal({
  bus,
  state,
  subscribe,
}: LookPortalOptions): Promise<() => void> {
  const values = (): ReadonlyMap<string, Variant> => {
    const { dark, accent } = state();
    return new Map([
      ['color-scheme', new Variant('u', dark ? 1 : 2)],
      ['accent-color', new Variant('(ddd)', accent)],
    ]);
  };
  const wanted = (names: readonly string[]): boolean =>
    names.length === 0 ||
    names.some(
      (name) =>
        name === '' ||
        name === APPEARANCE ||
        (name.endsWith('*') && APPEARANCE.startsWith(name.slice(0, -1))),
    );
  const unexport = bus.export(PATH, {
    name: SETTINGS,
    properties: { version: { signature: 'u', get: () => 1 } },
    signals: { SettingChanged: 'ssv' },
    methods: {
      ReadAll: {
        in: 'as',
        out: 'a{sa{sv}}',
        call: ([names]) => [new Map(wanted(texts(names)) ? [[APPEARANCE, values()]] : [])],
      },
      Read: {
        in: 'ss',
        out: 'v',
        call: ([group, key]) => {
          const value = group === APPEARANCE ? values().get(text(key)) : undefined;
          if (!value) throw new Error('There is no such setting.');
          return [value];
        },
      },
    },
  });
  if (!(await bus.requestName(LOOK_NAME))) {
    unexport();
    throw new Error('Another program tells the look of the desktop.');
  }
  let told = values();
  const stop = subscribe(() => {
    const before = told;
    told = values();
    for (const [key, value] of told) {
      if (JSON.stringify(before.get(key)?.value) === JSON.stringify(value.value)) continue;
      bus.emit({
        path: PATH,
        interface: SETTINGS,
        member: 'SettingChanged',
        signature: 'ssv',
        body: [APPEARANCE, key, value],
      });
    }
  });
  return () => {
    stop();
    unexport();
  };
}
