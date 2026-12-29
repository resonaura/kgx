/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { smallPicture } from '../../programs/media/thumb.js';
import {
  firstStickies,
  followStickies,
  intoNotes,
  openStickies,
  PANEL_SIZE,
  stickiesMenus,
  StickiesSession,
  StickyApp,
  StickyPanel,
  STRIP,
  type Panel,
  type StickyWindow,
} from '../../programs/stickies/index.js';
import { say } from '../../locale/messages.js';
import { dataBytes } from '../../programs/notes/index.js';
import type { Guest, GuestHome } from '../guests.js';
import { createVfsNotesHost } from '../dialogs.js';
import { createPageClipboard, createPageHost } from '../page.js';
import type { MockSystem } from '../system.js';
import { useProgramWindow, type Props } from '../window.js';

const APP = 'stickies';
const limitsOf = ({ rolled }: Pick<StickyWindow, 'rolled'>) =>
  rolled
    ? { minWidth: 140, minHeight: STRIP, maxHeight: STRIP }
    : { minWidth: 140, minHeight: 80, maxHeight: undefined };

/** The window of a note may become smaller again after the program has asked for a size. */
function useNoteWindow(props: Props, limits: ReturnType<typeof limitsOf> | null) {
  const window = useProgramWindow(props);
  const { id, system } = props;
  const { resize } = window;
  const least = limits?.minHeight;
  const most = limits?.maxHeight;
  return React.useMemo(
    () => ({
      ...window,
      resize: (size: { readonly width: number; readonly height: number }) => {
        resize?.(size);
        if (least !== undefined)
          system.compositor.change(id, { minWidth: 140, minHeight: least, maxHeight: most });
      },
    }),
    [window, resize, system, id, least, most],
  );
}

const Note = React.memo(function Note({
  session,
  sticky,
  ...props
}: Props & { readonly session: StickiesSession; readonly sticky: string }) {
  React.useSyncExternalStore(session.store.subscribe, session.store.state, session.store.state);
  const rolled = session.sticky(sticky)?.rolled === true;
  const window = useNoteWindow(props, limitsOf({ rolled }));
  return <StickyApp window={window} session={session} id={sticky} />;
});
const Side = React.memo(function Side({
  session,
  which,
  ...props
}: Props & { readonly session: StickiesSession; readonly which: Panel }) {
  return <StickyPanel window={useProgramWindow(props)} session={session} which={which} />;
});

/** The notes as windows of the page: the windows that there are become those that there should be. */
class NoteWindows {
  readonly notes = new Map<number, string>();
  readonly panels = new Map<number, Panel>();
  private busy = false;

  constructor(
    private readonly session: StickiesSession,
    private readonly system: MockSystem,
  ) {}

  /** The windows that the person has closed by the shell: their notes wait for the next time. */
  private readonly missed = (): void => {
    if (this.busy) return;
    const there = new Set(this.system.compositor.state().windows.map(({ id }) => id));
    for (const [window, note] of this.notes) {
      if (there.has(window)) continue;
      this.notes.delete(window);
      this.session.away(note);
    }
    for (const window of this.panels.keys()) if (!there.has(window)) this.panels.delete(window);
  };

  private readonly follow = (): void => {
    if (this.busy) return;
    this.busy = true;
    const { compositor } = this.system;
    const wanted = new Map(this.session.windows().map((one) => [one.id, one]));
    const open = new Set<string>();
    for (const [window, note] of this.notes) {
      const want = wanted.get(note);
      if (!want) {
        this.notes.delete(window);
        compositor.close(window);
        continue;
      }
      open.add(note);
      const { title, above, row } = want;
      const now = compositor.state().windows.find(({ id }) => id === window);
      if (now && (now.title !== title || now.above !== above || now.row?.turn !== row?.turn))
        compositor.change(window, { title, above, row });
    }
    for (const want of wanted.values()) {
      if (open.has(want.id)) continue;
      const { title, above, width, height, rolled, row } = want;
      const id = compositor.open({
        appId: APP,
        title,
        above,
        note: true,
        row,
        width,
        height: rolled ? STRIP : height,
        wantsFrame: false,
        ...limitsOf(want),
      });
      this.notes.set(id, want.id);
    }
    this.busy = false;
  };

  show(which: Panel, title: string): void {
    const { compositor } = this.system;
    const open = [...this.panels].find(([, one]) => one === which);
    if (open) return compositor.focus(open[0]);
    const { width, height } = PANEL_SIZE[which];
    const id = compositor.open({
      appId: APP,
      title,
      width,
      height,
      minWidth: width,
      minHeight: height,
      maxWidth: width,
      maxHeight: height,
      above: true,
      note: true,
      wantsFrame: false,
    });
    this.panels.set(id, which);
  }

  start(): () => void {
    const stops = [
      this.session.store.subscribe(this.follow),
      this.session.view.subscribe(this.follow),
      this.system.compositor.subscribe(this.missed),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }
}

export function stickiesGuest(home: GuestHome): Guest {
  const { keep, dialogs, io, locale, notes, printing } = home;
  const files = createVfsNotesHost(dialogs, io);
  const { copy, openLink } = createPageHost();
  const languages = (): readonly string[] => locale().preferredLanguages;
  let system: MockSystem | undefined;
  let windows: NoteWindows | undefined;
  const session: StickiesSession = new StickiesSession(
    openStickies(keep(APP), () => firstStickies((text, values) => say(languages(), text, values))),
    {
      ask: async (question) =>
        (await system?.ports.systemDialogs?.present({ ...question, appId: APP }))?.action ?? null,
      open: () => files.open('text'),
      save: async (name, data) => {
        const path = await dialogs.savePath({ defaultName: name, prompt: 'Save' });
        if (path) await io.write(path, dataBytes(data));
        return Boolean(path);
      },
      copy,
      paste: async () => (await createPageClipboard().paste?.()) ?? null,
      openLink,
      print: printing.askHtml,
      shrink: (bytes, name) => smallPicture(bytes, name, 1000),
      toNotes: async (library) => {
        notes.store.set((known) => intoNotes(known, library, session.t));
        system?.ports.apps.launch('notes');
      },
      panel: (which) => windows?.show(which, session.t(which === 'fonts' ? 'Fonts' : 'Colors')),
    },
    languages,
  );
  return {
    id: APP,
    launch: () => session.show(),
    open: (links) => followStickies(session, links),
    draw: (props) => {
      const panel = windows?.panels.get(props.id);
      if (panel) return <Side {...props} session={session} which={panel} />;
      const sticky = windows?.notes.get(props.id);
      return sticky === undefined ? null : <Note {...props} session={session} sticky={sticky} />;
    },
    menus: () => stickiesMenus(session),
    start: (now) => {
      system = now;
      windows = new NoteWindows(session, now);
      return windows.start();
    },
    end: () => void session.store.flush(),
  };
}
