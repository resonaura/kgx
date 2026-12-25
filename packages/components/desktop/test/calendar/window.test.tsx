/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider } from '@kgx/ui';
import { createMemoryStore } from '../../src/mocks/index.js';
import { CalendarApp, CalendarSession, openCalendar } from '../../src/programs/calendar/index.js';
import { PROGRAMS } from '../../src/programs/catalogue.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

async function mount(width: number) {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(500);
  const session = new CalendarSession(openCalendar(createMemoryStore()), {
    open: async () => [],
    save: async () => undefined,
    openLink: () => undefined,
  });
  const onClose = vi.fn();
  const window = { width, height: 500, controls: { active: true, onClose } };
  const parent = document.createElement('div');
  document.body.append(parent);
  const root = createRoot(parent);
  await act(async () =>
    root.render(
      <KgxUiProvider design={mizu} mode="light" viewport={{ reducedMotion: true }}>
        <CalendarApp window={window} session={session} />
      </KgxUiProvider>,
    ),
  );
  cleanup.push(() => act(() => root.unmount()));
  return { onClose, session };
}
const named = (name: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[aria-label="${name}"]`);
const press = (name: string) => act(async () => named(name)?.click());

const least = PROGRAMS.find(({ id }) => id === 'calendar')?.limits?.minWidth ?? 0;

it.each([least, 735, 736, 1200])('has the buttons of its window at %i pixels', async (width) => {
  const { onClose } = await mount(width);
  await press('Close');
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('shows the calendars in a narrow window only when asked, and keeps the choice for a wide one', async () => {
  const { session } = await mount(least);
  const chosen = session.store.state().preferences.sidebar;
  expect(named('Calendars')).toBeNull();
  await press('Show Calendars');
  expect(named('Calendars')).not.toBeNull();
  expect(named('Close')).not.toBeNull();
  await press('Hide Calendars');
  expect(named('Calendars')).toBeNull();
  expect(session.store.state().preferences.sidebar).toBe(chosen);
});
