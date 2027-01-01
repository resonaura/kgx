/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import {
  Box,
  Button,
  Text,
  TextInput,
  Stack,
  Row,
  formatFileSize,
  useUiLanguage,
  type MenuEntry,
} from '@kgx/ui';
import { px, corners, insets, SolidMaterial, colorToken } from '@kgx/ir';
import type { DesktopEntry, DesktopItemsPort } from './list.js';
import { useShell } from '../context.js';
import { linkTo } from '../../programs/links.js';
import { useLocalize } from '../../locale/i18n.js';

export function useCommands({
  port,
  entries,
  items,
  selection,
  select,
  share,
  look,
  open,
  fail,
  navigate,
}: {
  port: DesktopItemsPort;
  entries: readonly DesktopEntry[];
  items: readonly DesktopEntry[];
  selection: readonly string[];
  select: (ids: readonly string[]) => void;
  share: (item: DesktopEntry) => void;
  look: (id: string) => void;
  open: (item: DesktopEntry) => void;
  fail: (message: string | undefined) => void;
  navigate: (key: string, extend: boolean) => void;
}) {
  const shell = useShell(),
    t = useLocalize(),
    language = useUiLanguage();
  const { actions } = port;
  const desk = shell.state().wishes.desk;
  const [rename, edit] = React.useState<Pick<DesktopEntry, 'id' | 'name'>>();
  const [name, type] = React.useState('');
  const [info, inspect] = React.useState<readonly DesktopEntry[]>();
  const chosenIds = new Set(selection);
  const selected = items.filter((item) => chosenIds.has(item.id));
  const editable = (list: readonly DesktopEntry[]) =>
    list.filter((item) => item.kind === 'file' || item.kind === 'folder').map((item) => item.id);
  const ids = editable(selected);
  const selectedFiles = selected.flatMap((item) => item.members ?? [item]);
  const copyIds = editable([...new Map(selectedFiles.map((item) => [item.id, item])).values()]);
  const run = (job: () => Promise<readonly string[]>) => {
    fail(undefined);
    void job().then(select, (reason) => fail(String(reason)));
  };
  const folder = () => {
    if (!actions) return;
    let next = t('untitled folder'),
      n = 2;
    const taken = new Set(entries.map((item) => item.name));
    while (taken.has(next)) next = t('untitled folder') + ' ' + n++;
    run(async () => {
      const id = await actions.folder(next);
      type(next);
      edit({ id, name: next });
      return [id];
    });
  };
  const renameItem = (item: DesktopEntry) => {
    type(item.name);
    edit(item);
  };
  const commit = () => {
    if (!rename || !actions || !name.trim()) return;
    edit(undefined);
    if (name !== rename.name) run(async () => [await actions.rename(rename.id, name)]);
  };
  const copy = (chosen: readonly string[]) => {
    if (chosen.length) actions?.copy(chosen);
  };
  const trash = (chosen: readonly string[]) => {
    if (actions && chosen.length)
      run(async () => {
        await actions.trash(chosen);
        return [];
      });
  };
  const onKeyDown = (event: HostKeyEvent) => {
    if (rename || info) return;
    const key = event.key.toLowerCase(),
      cmd = event.metaKey || event.ctrlKey;
    const first = selected.find((item) => item.id === selection.at(-1)) ?? selected.at(-1);
    if (cmd && key === 'a') select(items.map((item) => item.id));
    else if (cmd && key === 'c') copy(copyIds);
    else if (cmd && key === 'v' && actions) {
      if (!event.repeat) run(() => actions.paste());
    } else if (cmd && key === 'd' && actions && ids.length) {
      if (!event.repeat) run(() => actions.duplicate(ids));
    } else if (cmd && key === 'n' && event.shiftKey) {
      if (!event.repeat) folder();
    } else if (cmd && key === 'i') inspect(selected);
    else if (((cmd && key === 'backspace') || key === 'delete') && !event.repeat) trash(ids);
    else if (key === 'escape') select([]);
    else if (key === 'f2' && first && actions && ids.includes(first.id)) renameItem(first);
    else if (first && (key === 'enter' || (cmd && (key === 'o' || key === 'arrowdown'))))
      open(first);
    else if (first && key === ' ' && port.media) {
      if (first.members) open(first);
      else look(first.id);
    } else if (key.startsWith('arrow')) navigate(key, !!event.shiftKey);
    else return;
    event.stopPropagation();
    event.preventDefault();
  };
  const top: MenuEntry[] = [
    ...(actions
      ? [
          { label: t('New Folder'), shortcut: '⇧⌘N', onSelect: folder },
          { label: t('Paste Item'), shortcut: '⌘V', onSelect: () => run(() => actions.paste()) },
          'separator' as const,
        ]
      : []),
    { label: t('Get Info'), shortcut: '⌘I', onSelect: () => inspect([]) },
  ];
  const options: MenuEntry[] = [
    {
      label: t('Use Stacks'),
      checked: desk.stacks,
      onSelect: () => shell.wish({ desk: { ...desk, stacks: !desk.stacks } }),
    },
    {
      label: t('Group Stacks By'),
      submenu: (
        [
          ['kind', 'Kind'],
          ['opened', 'Date Last Opened'],
          ['added', 'Date Added'],
          ['modified', 'Date Modified'],
          ['created', 'Date Created'],
          ['tags', 'Tags'],
        ] as const
      ).map(([groupBy, label]) => ({
        label: t(label),
        checked: groupBy === desk.groupBy,
        onSelect: () => shell.wish({ desk: { ...desk, stacks: true, groupBy } }),
      })),
    },
    {
      label: t('Show View Options'),
      onSelect: () =>
        shell.openWith(
          shell.ports.apps
            .state()
            .installed.find((app) => app.id === 'settings' || app.id.endsWith('.settings'))?.id ??
            'settings',
          [linkTo('page', 'Dock')],
        ),
    },
  ];
  const menu = (item: DesktopEntry): readonly MenuEntry[] => {
    const group = chosenIds.has(item.id) ? selected : [item];
    const chosen = editable(group);
    return [
      { label: t('Open'), onSelect: () => open(item) },
      ...(port.media && !item.members
        ? [{ label: t('Quick Look'), onSelect: () => look(item.id) }]
        : []),
      { label: t('Get Info'), onSelect: () => inspect(group) },
      ...(group.length === 1 && item.entry && port.media
        ? [{ label: t('Share…'), onSelect: () => share(item) }]
        : []),
      ...(actions && chosen.length
        ? [
            'separator' as const,
            ...(group.length === 1
              ? [{ label: t('Rename'), onSelect: () => renameItem(item) }]
              : []),
            { label: t('Copy'), shortcut: '⌘C', onSelect: () => copy(chosen) },
            {
              label: t('Duplicate'),
              shortcut: '⌘D',
              onSelect: () => run(() => actions.duplicate(chosen)),
            },
            { label: t('Move to Trash'), onSelect: () => trash(chosen) },
          ]
        : []),
    ];
  };
  const close = () => {
    edit(undefined);
    inspect(undefined);
  };
  const summary = info?.length ? info : entries;
  const bytes = summary.reduce((total, item) => total + (item.entry?.size ?? 0), 0);
  const panel = (rename || info) && (
    <Box
      role="dialog"
      ariaLabel={t(rename ? 'Rename' : 'Get Info')}
      onBackdropPress={close}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          close();
        }
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 99,
        },
      }}
    >
      <Stack
        gapPx={14}
        style={{
          layout: { width: px(320), padding: insets(20) },
          corners: corners(18),
          material: new SolidMaterial(colorToken('surfaceElevated')),
          shadows: [{ offsetX: 0, offsetY: 10, blurRadius: 32, color: colorToken('shadow', 0.38) }],
        }}
      >
        <Text weight={600} size={15}>
          {rename
            ? t('Rename')
            : !info?.length
              ? t('Desktop')
              : info.length === 1
                ? info[0]?.name
                : t('Get Info')}
        </Text>
        {rename ? (
          <TextInput
            autoFocus
            ariaLabel={t('Rename')}
            value={name}
            onChange={type}
            onSubmit={commit}
          />
        ) : (
          <>
            <Text>
              {summary.length} {t('items')} · {formatFileSize(bytes, language)}
            </Text>
            {info?.length === 1 && <Text tone="secondary">{info[0]?.id}</Text>}
          </>
        )}
        <Row justify="end">
          {rename && <Button onClick={close}>{t('Cancel')}</Button>}
          <Button variant="primary" onClick={rename ? commit : close}>
            {t('Done')}
          </Button>
        </Row>
      </Stack>
    </Box>
  );
  return { top, options, onKeyDown, menu, panel };
}
