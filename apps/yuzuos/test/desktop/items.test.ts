/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import { expect, it, vi } from 'vitest';
import { decodeLabel } from '../../src/services/system/labels.js';
import { drives } from '../../src/services/system/items.js';

it('keeps the system disk, user volumes and network shares, ignoring duplicate mounts and system paths', async () => {
  const open = vi.fn();
  const items = drives(
    [
      ['/proc', 'proc'],
      ['/boot', 'vfat'],
      ['/media/OS', 'apfs'],
      ['/mnt/Windows', 'ntfs'],
      ['/mnt/Windows', 'ntfs'],
      ['/media/Ubuntu', 'ext4'],
      ['/run/media/me/camera', 'vfat'],
      ['/mnt/shared', 'cifs'],
    ].map(([path = '', type = '']) => ({ path, type, source: 'disk', readOnly: true })),
    open,
  );
  expect(items.map(({ kind, design }) => [kind, design])).toEqual([
    ['drive', 'system'],
    ['drive', 'macOS'],
    ['drive', 'Windows'],
    ['drive', 'Linux'],
    ['external', 'external'],
    ['network', 'network'],
  ]);
  await items[1]?.open();
  expect(open).toHaveBeenCalledWith('/media/OS');
});

it('decodes escaped udev labels as UTF-8 and strips control characters', () => {
  expect(decodeLabel('Yuzu\\x20HD')).toBe('Yuzu HD');
  expect(decodeLabel('\\xd0\\xae\\xd0\\xb7\\xd1\\x83\\x0aHD')).toBe('Юзу HD');
});
