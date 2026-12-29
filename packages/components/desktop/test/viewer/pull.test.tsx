// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider } from '@kgx/ui';
import { createBlankPdfPage, writePdf } from '../../src/programs/viewer/pdf/writer.js';
import { ViewerSession } from '../../src/programs/viewer/session.js';
import { PageStrip } from '../../src/programs/viewer/sidebar/pages.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
let unmount = (): void => undefined;
afterEach(() => act(() => unmount()));

const refs = (session: ViewerSession): readonly (number | undefined)[] =>
  (session.state().pdf?.pages ?? []).map(({ source }) => source?.index);

function Pages({ session }: { readonly session: ViewerSession }): React.ReactElement {
  const state = React.useSyncExternalStore(session.view.subscribe, session.view.state);
  return <PageStrip session={session} state={state} />;
}

it('a page that is pulled goes to its new place, though it is let go in the same frame', async () => {
  const pages = ['a', 'b', 'c'].map((id) => createBlankPdfPage(id, 118, 100));
  const file = writePdf({ title: '', author: '', subject: '', pages });
  const session = new ViewerSession({ read: async () => file, list: async () => [] });
  await session.openById('a.pdf');
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  unmount = () => root.unmount();
  await act(async () =>
    root.render(
      <KgxUiProvider design={mizu} mode="light" viewport={{ reducedMotion: true }}>
        <Pages session={session} />
      </KgxUiProvider>,
    ),
  );
  const first = host.querySelector('[aria-label="Page 1"]');
  if (!first) throw new Error('There is no page.');
  const send = (type: string, clientY: number): void =>
    void first.dispatchEvent(
      new PointerEvent(type, { bubbles: true, clientX: 40, clientY, pointerId: 1, button: 0 }),
    );
  await act(async () => {
    send('pointerdown', 50);
    send('pointermove', 90);
    send('pointermove', 240);
    send('pointerup', 240);
  });
  expect(refs(session)).toEqual([1, 0, 2]);
  await act(async () => {
    send('pointerdown', 50);
    send('pointermove', 53);
    send('pointerup', 53);
  });
  expect(refs(session)).toEqual([1, 0, 2]);
});
