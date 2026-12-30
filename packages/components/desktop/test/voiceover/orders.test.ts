/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { DesktopShell } from '../../src/core/shell.js';
import { createMockSystem } from '../../src/mocks/system.js';
import { obey, readOrder } from '../../src/programs/shortcuts/index.js';
import { FIRST, VoiceOverStore } from '../../src/voiceover/settings.js';

const SCREEN = {
  id: 'main',
  name: 'Built-in',
  frame: { x: 0, y: 0, width: 1440, height: 900 },
  insets: { top: 30, bottom: 80, left: 0, right: 0 },
  scale: 2,
};

it('lets shortcuts turn VoiceOver on and speak with it, when the person allows that', async () => {
  const system = createMockSystem({ content: () => null, startMs: 0 });
  const store = new VoiceOverStore({
    load: () => JSON.stringify({ ...FIRST, on: false }),
    save: () => undefined,
  });
  const shell = new DesktopShell({ ...system.ports, voiceover: { store } }, [SCREEN]);
  const said: string[] = [];
  const quiet = store.onAnnounce((text) => said.push(text));

  await expect(obey(shell, { do: 'announce', text: 'early' })).rejects.toMatchObject({
    problem: 'unable',
  });
  await obey(shell, { do: 'voiceover', to: 'toggle' });
  expect(store.state().on).toBe(true);
  await obey(shell, { do: 'announce', text: 'Tea is ready' });
  expect(said).toEqual(['Tea is ready']);

  store.change({ controlled: false });
  await expect(obey(shell, { do: 'voiceover', to: 'off' })).rejects.toMatchObject({
    problem: 'refused',
  });
  expect(store.state().on).toBe(true);
  quiet();

  const bare = new DesktopShell(system.ports, [SCREEN]);
  await expect(obey(bare, { do: 'voiceover', to: 'on' })).rejects.toMatchObject({
    problem: 'unable',
  });
  expect(readOrder({ do: 'announce', text: 4 })).toBeNull();
  expect(readOrder({ do: 'voiceover', to: 'on' })).toEqual({ do: 'voiceover', to: 'on' });
});
