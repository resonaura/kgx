/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, ContextMenu, KgxUiThemeScope, useKgxUi } from '@kgx/ui';
import { localizeMenu, useLocalize, useTranslation } from '../../locale/i18n.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { Editor } from '../notes/editor/editor.js';
import { boxOf } from '../notes/editor/places.js';
import type { Writer } from '../notes/text/writer.js';
import { STRIP, type Sticky } from './library/types.js';
import { pressStickyKey } from './keys.js';
import { stickyMenu } from './menus.js';
import type { StickiesSession } from './session.js';
import { tintOf } from './view/paper.js';
import { Strip } from './view/strip.js';

const SPACE = { side: 12, top: 8, bottom: 16 } as const;
const SIZE = 14;
const PICTURE = /^image\//;

const picturesOf = async (files: FileList) =>
  Promise.all(
    [...files]
      .filter(({ type }) => PICTURE.test(type))
      .map(async (file) => ({
        name: file.name,
        bytes: new Uint8Array(await file.arrayBuffer()),
      })),
  );

export function useStickies(session: StickiesSession) {
  const { store, view } = session;
  return {
    library: React.useSyncExternalStore(store.subscribe, store.state, store.state),
    view: React.useSyncExternalStore(view.subscribe, view.state, view.state),
  };
}

/** The window is as high as its note asks, and the note keeps the size that a hand gives it. */
function useSize(window: ProgramWindow, session: StickiesSession, sticky: Sticky): void {
  const { width, height, resize } = window;
  const { id, rolled, height: tall } = sticky;
  const last = React.useRef({ rolled, width, height });
  React.useEffect(() => {
    const before = last.current;
    last.current = { rolled, width, height };
    if (before.rolled !== rolled) resize?.({ width, height: rolled ? STRIP : tall });
    else if (before.width === width && before.height === height) return;
    // A strip is no size of a note: the window is only on its way to be opened.
    else if (!rolled && height > STRIP * 2) session.change({ width, height }, id);
  }, [session, id, rolled, tall, width, height, resize]);
}

function Note({
  window,
  session,
  sticky,
  writer,
}: {
  readonly window: ProgramWindow;
  readonly session: StickiesSession;
  readonly sticky: Sticky;
  readonly writer: Writer;
}) {
  const t = useTranslation();
  const localize = useLocalize();
  const { view } = useStickies(session);
  const { viewport } = useKgxUi();
  const { width, height, controls, backdrop, resize } = window;
  const { id, paper, rolled } = sticky;
  const active = controls?.active !== false;
  const ground = useWindowKeys(window, rolled ? 'rolled' : 'open');
  const [over, setOver] = React.useState(false);
  const top = React.useRef<unknown>(null);
  const end = React.useRef<unknown>(null);
  const clear = sticky.clear && backdrop !== undefined && !viewport.reducedTransparency;
  React.useSyncExternalStore(writer.subscribe, writer.state, writer.state);
  useSize(window, session, sticky);
  /** Rises when the note comes to the front, and its text is to take the keyboard. */
  const [fronts, setFronts] = React.useState(0);
  React.useEffect(() => {
    if (!active) return undefined;
    session.activate(id);
    // Until its window has the keys no field in it can take them.
    const wait = setTimeout(() => setFronts((count) => count + 1), 0);
    return () => clearTimeout(wait);
  }, [active, session, id]);
  React.useEffect(() => {
    backdrop?.(clear ? [{ x: 0, y: 0, width, height }] : [], 'glass');
  }, [backdrop, clear, width, height]);

  const title = session.windows().find((one) => one.id === id)?.title ?? '';
  const roll = (): void => session.roll(id);
  const fit = (): void => {
    const [from, to] = [boxOf(top.current), boxOf(end.current)];
    if (!from || !to) return;
    const text = to.y - from.y + SPACE.top + SPACE.bottom;
    resize?.({ width, height: Math.max(90, Math.min(900, Math.ceil(text + STRIP))) });
  };
  const mine = view.active === id;
  return (
    <ContextMenu
      aria-label={title}
      items={localizeMenu(stickyMenu(session), localize)}
      onOpenChange={(open) => {
        if (open) session.activate(id);
      }}
      style={{ layout: { width: pct(100), height: pct(100) } }}
    >
      <KgxUiThemeScope mode="light">
        <Box
          // An open note leaves the keys to its text.
          boxRef={rolled ? ground : undefined}
          tabIndex={-1}
          dataKind="sticky"
          onKeyDown={(event) => {
            if (!pressStickyKey(session, event)) return;
            event.preventDefault();
            event.stopPropagation();
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDragEnd={() => setOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setOver(false);
            void picturesOf(event.dataTransfer.files).then((files) => session.attach(id, files));
          }}
          style={{
            layout: { width: pct(100), height: pct(100), overflow: 'hidden' },
            material: new SolidMaterial(colorToken('surface', clear ? 0.55 : 1)),
            typography: { color: colorToken('textPrimary') },
          }}
        >
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'column',
                width: pct(100),
                height: pct(100),
              },
              material: new SolidMaterial(tintOf(paper, over ? 1.5 : 1)),
            }}
          >
            <Strip
              sticky={sticky}
              title={title}
              active={active}
              onClose={() => void session.close(id)}
              onRoll={roll}
              onFit={fit}
            />
            {height > STRIP + 8 && (
              <Editor
                writer={writer}
                library={session.shelf()}
                title={t('Note')}
                readOnly={false}
                size={SIZE}
                hits={[]}
                hit={0}
                wanted={active && fronts > 0 ? fronts + (mine ? view.writing : 0) : 0}
                placeholder=""
                space={SPACE}
                above={<Box boxRef={top} style={{ layout: { height: px(0) } }} />}
                below={<Box boxRef={end} style={{ layout: { height: px(0) } }} />}
                onCopy={session.host.copy}
                onPaste={session.host.paste}
                onLink={session.host.openLink}
                onSave={() => undefined}
              />
            )}
          </Box>
        </Box>
      </KgxUiThemeScope>
    </ContextMenu>
  );
}

/** One note on the desktop. */
export function StickyApp({
  window,
  session,
  id,
}: {
  readonly window: ProgramWindow;
  readonly session: StickiesSession;
  readonly id: string;
}): React.ReactElement {
  const { library } = useStickies(session);
  const sticky = library.stickies.find((one) => one.id === id);
  const writer = session.writer(id);
  if (!sticky || !writer) return <Box style={{ layout: { padding: insets(0) } }} />;
  return <Note window={window} session={session} sticky={sticky} writer={writer} />;
}
