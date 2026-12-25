/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider } from '@kgx/ui';
import { createMemoryStore, createPageHost } from '../../src/mocks/index.js';
import { PROGRAMS } from '../../src/programs/catalogue.js';
import { firstNotes, NotesApp, NotesSession, openNotes } from '../../src/programs/notes/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
let unmount = (): void => undefined;
afterEach(() => {
  unmount();
  document.body.replaceChildren();
});

async function mount(width: number): Promise<void> {
  const session = new NotesSession(openNotes(createMemoryStore(), firstNotes), createPageHost());
  const parent = document.createElement('div');
  document.body.append(parent);
  const root = createRoot(parent);
  unmount = () => act(() => root.unmount());
  await act(async () =>
    root.render(
      <KgxUiProvider design={mizu} mode="light" viewport={{ reducedMotion: true }}>
        <NotesApp window={{ width, height: 600, controls: { active: true } }} session={session} />
      </KgxUiProvider>,
    ),
  );
}
const named = (name: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[aria-label="${name}"]`);

const least = PROGRAMS.find(({ id }) => id === 'notes')?.limits?.minWidth ?? Infinity;

it('fits in half of a screen of 1280 pixels, with a gap around it', () => {
  expect(least).toBeLessThanOrEqual(1280 / 2 - 3 * 8);
});

it('has the tools for the text in the menu where they have no room', async () => {
  await mount(626);
  expect(named('Search Notes')).not.toBeNull();
  expect(named('Checklist')).toBeNull();
  await act(async () => named('Note Options')?.click());
  for (const label of ['Checklist', 'Table', 'Attach File'])
    expect(document.body.textContent).toContain(label);
});

it('has them over the note in a wide window', async () => {
  await mount(1000);
  expect(named('Checklist')).not.toBeNull();
});
