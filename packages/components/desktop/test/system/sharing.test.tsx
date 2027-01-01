// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */

import * as React from 'react';
import { expect, it, vi } from 'vitest';
import { BackdropMaterial, rgba, SolidMaterial } from '@kgx/ir';
import { WindowFrame } from '@kgx/shell';
import type { FileEntry } from '@kgx/ui';
import { DesktopShell } from '../../src/index.js';
import { createMockSystem } from '../../src/mocks/index.js';
import { settingsOf } from '../../src/core/settings.js';
import { ShareDialog, available } from '../../src/programs/media/share.js';
import { phoneRegion } from '../../src/programs/phone-mirror/geometry.js';
import { DESK, readDesk } from '../../src/system/desk.js';
import { screen } from '../fixtures/screen.js';

const entry: FileEntry = {
  id: '/note.txt',
  name: 'note.txt',
  type: 'file',
  parentId: '/',
  size: 23,
};

it('limits the actions to the file kind and does not open a remote-only item', () => {
  const media = { read: vi.fn(), moviePath: () => entry.id, sharing: { handoff: vi.fn() } };
  expect(available({ entry, media })).toEqual(['mail', 'messages', 'notes']);
  expect(available({ entry: { ...entry, name: 'photo.jpg' }, media })).toEqual([
    'mail',
    'messages',
    'photos',
  ]);
  expect(available({ entry: { ...entry, cloudStatus: 'cloud' }, media })).toEqual([]);
  expect(available({ entry: { ...entry, cloudStatus: 'downloading' }, media })).toEqual([]);
  expect(media.read).not.toHaveBeenCalled();
});

it('uses persistent preferences and hands off a single path only after the user clicks', async () => {
  const frame = {
    id: 'one',
    frame: { x: 0, y: 0, width: 1280, height: 720 },
    insets: { top: 30, bottom: 70, left: 0, right: 0 },
    scale: 1,
  };
  const shell = new DesktopShell(
    createMockSystem({ content: () => null, startMs: 0 }).ports,
    [frame],
    { desk: DESK },
  );
  const settings = settingsOf(shell);
  const handoff = vi.fn(async () => {});
  const close = vi.fn();
  const media = { read: vi.fn(), moviePath: () => entry.id, sharing: { settings, handoff } };
  const page = screen(<ShareDialog entry={entry} media={media} close={close} />);
  try {
    page.click(page.named('Edit Extensions…'));
    page.click(page.named('Mail', 'switch'));
    page.click(page.named('Done'));
    const saved = readDesk(JSON.parse(JSON.stringify(settings.state().wishes.desk)), DESK);
    expect(saved.disabledShares).toEqual(['mail']);
    expect(page.all('[aria-label="Mail"]')).toHaveLength(0);
    expect(handoff).not.toHaveBeenCalled();
    await React.act(async () => page.click(page.named('Messages', 'button')));
    expect(handoff).toHaveBeenCalledWith('messages', entry.id);
    expect(close).toHaveBeenCalledTimes(1);
    expect(media.read).not.toHaveBeenCalled();
  } finally {
    page.close();
  }
});

it('keeps the phone silhouette during activation and reveals only a live material', () => {
  const rect = { x: 0, y: 0, width: 380, height: 740 };
  const part = phoneRegion(rect.width, rect.height);
  expect(part).toEqual({ x: 5, y: 38, width: 370, height: 697 });
  expect(phoneRegion(rect.width, rect.height, true)).toEqual(rect);
  const material = new BackdropMaterial(
    { blurRadius: 20, tintColor: rgba(35, 35, 35) },
    { fallbackColor: rgba(25, 25, 25) },
  );
  const props = {
    title: 'Phone Mirror',
    rect,
    chromeless: true,
    bare: true,
    backdrop: [part],
    material,
    onFocus: vi.fn(),
  };
  const page = screen(<WindowFrame {...props} active={false} />);
  const reveal = () => page.all('[data-kgx-kind="window-material-reveal"]');
  try {
    const backdrop = page.all('[data-kgx-kind="window-backdrop"]')[0];
    expect(backdrop).toBeDefined();
    expect(reveal()).toHaveLength(0);
    page.render(<WindowFrame {...props} active />);
    expect(reveal()).toHaveLength(1);
    page.render(<WindowFrame {...props} active backdrop={[rect]} />);
    expect(page.all('[data-kgx-kind="window-backdrop"]')[0]).toBe(backdrop);
    page.render(<WindowFrame {...props} active material={new SolidMaterial(rgba(45, 45, 45))} />);
    expect(reveal()).toHaveLength(0);
  } finally {
    page.close();
  }
});
