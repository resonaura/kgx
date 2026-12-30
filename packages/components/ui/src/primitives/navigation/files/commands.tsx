/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Row, Pressable, Text } from '../../elements.js';
import { Button } from '../../kit/button.js';
import { Progress } from '../../kit/stepper.js';
import { KgxIcon } from '../../icons/lucide.js';
import { normalizeSystemIcon } from '../../layout/style-context.js';
import type { MenuActionItem, MenuEntry } from '../../kit/menu.js';
import type {
  FileEntry,
  FileOpener,
  FileOperation,
  FileSystemAdapter,
  FileTag,
} from './filesystem.js';
import { formatSize } from './model.js';
import type { FileProgress } from './work.js';
import { useSay, useUiLanguage, type Say } from '../../provider/language.js';

export type Editor = { readonly type: 'setTags' | 'setShared' };
export interface ClipboardItem {
  readonly type: 'copy' | 'move';
  readonly entries: readonly FileEntry[];
}

/** “Letter.txt”, or how many there are. */
export const namesOf = (entries: readonly FileEntry[], say: Say): string =>
  entries.length === 1
    ? say('“{name}”', { name: entries[0]?.name ?? '' })
    : say('{count} Items', { count: entries.length });

function Tags({
  entries,
  tags,
  onTags,
  dismiss,
}: {
  readonly entries: readonly FileEntry[];
  readonly tags: readonly FileTag[];
  readonly onTags: (name: string) => void;
  readonly dismiss: () => void;
}) {
  const say = useSay();
  return (
    <Row gapPx={8} wrap style={{ layout: { padding: insets(5, 10) } }}>
      {tags.map(({ name, color }) => {
        const active = entries.every((entry) => entry.tags?.includes(name));
        return (
          <Pressable
            key={name}
            ariaLabel={say('Tag {name}', { name: say(name) })}
            title={say(name)}
            ariaPressed={active}
            onActivate={() => {
              onTags(name);
              dismiss();
            }}
            style={{
              layout: { width: px(15), height: px(15), flexShrink: 0, padding: insets(0) },
              corners: corners(7.5, 'round'),
              material: new SolidMaterial(color ?? transparentColor),
              border: {
                width: active ? 2 : 1.25,
                style: 'solid',
                color: active
                  ? colorToken('textPrimary')
                  : color
                    ? transparentColor
                    : colorToken('textSecondary'),
              },
            }}
          />
        );
      })}
    </Row>
  );
}

/** Tags and sharing of what is chosen, above the list. */
export function FileEditor({
  editor,
  entries,
  onTags,
  onShare,
  dismiss,
  tags,
  busy,
}: {
  readonly editor: Editor;
  readonly entries: readonly FileEntry[];
  readonly onTags: (name: string) => void;
  readonly onShare: () => void;
  readonly dismiss: () => void;
  readonly tags: readonly FileTag[];
  readonly busy: boolean;
}) {
  const t = useSay();
  return (
    <Row gapPx={6} wrap paddingPx={8}>
      <Text size={12} weight={600}>
        {editor.type === 'setTags' ? t('Tags') : t('Shared')}
      </Text>
      {editor.type === 'setTags' ? (
        <Tags tags={tags} entries={entries} onTags={onTags} dismiss={dismiss} />
      ) : (
        <Button size="sm" isDisabled={busy} onPress={onShare}>
          {entries.every(({ shared }) => shared) ? t('Remove from Shared') : t('Add to Shared')}
        </Button>
      )}
      <Button size="sm" variant="secondary" onPress={dismiss} isDisabled={busy}>
        {t('Cancel')}
      </Button>
    </Row>
  );
}

const PROGRESS = {
  move: ['Moving “{name}”', 'Moving “{name}” and {left} more'],
  copy: ['Copying “{name}”', 'Copying “{name}” and {left} more'],
} as const;

const ONE_LINE = {
  layout: { minWidth: px(0), overflow: 'hidden' },
  text: { whiteSpace: 'nowrap', textOverflow: 'ellipsis' },
} as const;

/** What does not go right, what is being read, and how far a long change is. */
export function FileNotices({
  progress,
  failure,
  onFailure,
  reading,
}: {
  readonly progress: FileProgress | null;
  readonly failure?: string;
  readonly onFailure: { readonly label: string; readonly act: () => void };
  readonly reading: boolean;
}) {
  const language = useUiLanguage();
  const t = language.say;
  return (
    <>
      {progress && (
        <Row gapPx={10} style={{ layout: { padding: insets(6, 12) } }}>
          <Text size={12} style={ONE_LINE}>
            {t(PROGRESS[progress.type === 'move' ? 'move' : 'copy'][progress.left > 0 ? 1 : 0], {
              name: progress.name,
              left: progress.left,
            })}
          </Text>
          <Box style={{ layout: { flexGrow: 1, width: px(60), minWidth: px(40) } }}>
            <Progress aria-label={t('Progress')} value={progress.done} max={progress.total} />
          </Box>
          <Text size={12} tone="secondary" style={{ layout: { flexShrink: 0 } }}>
            {t('{done} of {total}', {
              done: formatSize(progress.done, language),
              total: formatSize(progress.total, language),
            })}
          </Text>
          <Button size="sm" variant="secondary" onPress={progress.stop}>
            {t('Stop')}
          </Button>
        </Row>
      )}
      {failure !== undefined ? (
        <Row paddingPx={6} role="alert">
          <Text size={12}>{failure}</Text>
          <Button size="sm" onPress={onFailure.act}>
            {onFailure.label}
          </Button>
        </Row>
      ) : reading ? (
        <Row paddingPx={6} role="status">
          <Text size={12}>{t('Loading folder…')}</Text>
        </Row>
      ) : null}
    </>
  );
}

export interface FileCommands {
  readonly say: Say;
  readonly source: FileSystemAdapter;
  readonly can: (type: FileOperation['type']) => boolean;
  /** The folder that new entries and pasted ones go to. */
  readonly destination?: string;
  readonly clipboard?: ClipboardItem;
  readonly openers: readonly FileOpener[];
  readonly create: (type: 'createDirectory' | 'createFile') => void;
  readonly gather: () => void;
  readonly paste: () => void;
  readonly rename: () => void;
  readonly compress: () => void;
  readonly extract: () => void;
  readonly apply: (type: 'trash' | 'duplicate' | 'restore') => void;
  readonly discard: (what: 'chosen' | 'trash') => void;
  readonly stage: (type: ClipboardItem['type']) => void;
  readonly onTags: (name: string) => void;
  readonly openWith: (opener: string) => void;
  readonly setOpener: (opener: string) => void;
  readonly inspect: () => void;
  /** Shows what is in the entry without a program for it. */
  readonly quickView?: (() => void) | undefined;
  readonly undo: () => void;
  readonly refresh: () => void;
}

const iconOf = ({ icon }: FileOpener): React.ReactNode =>
  icon === undefined ? undefined : typeof icon === 'function' ? (
    icon(16)
  ) : (
    <KgxIcon icon={normalizeSystemIcon(icon)} size={14} />
  );

function openWithMenu({ say, openers, openWith, setOpener, source }: FileCommands): MenuEntry[] {
  const able = openers.filter(({ other }) => !other);
  const rest = openers.filter(({ other }) => other);
  const [first, ...others] = able;
  if (openers.length === 0) return [];
  const row = (opener: FileOpener, choose: (id: string) => void): MenuActionItem => ({
    label: opener.name,
    icon: iconOf(opener),
    onSelect: () => choose(opener.id),
  });
  const menu: MenuEntry[] = [
    ...(first
      ? [{ ...row(first, openWith), label: say('{name} (default)', { name: first.name }) }]
      : []),
    ...(others.length > 0 ? ['separator' as const] : []),
    ...others.map((opener) => row(opener, openWith)),
  ];
  if (rest.length > 0)
    menu.push(...(first ? ['separator' as const] : []), {
      label: say('Other'),
      submenu: rest.map((opener) => row(opener, openWith)),
    });
  if (source.setOpener && openers.length > 1)
    menu.push('separator', {
      label: say('Always Open With'),
      submenu: openers.map((opener) => ({
        ...row(opener, setOpener),
        icon: undefined,
        checked: opener === first,
      })),
    });
  return [{ label: say('Open With'), submenu: menu }];
}

/** The menu for what is chosen, or for the folder itself where nothing is. */
export function fileCommands(ctx: FileCommands, entries: readonly FileEntry[]): MenuEntry[] {
  const { say, can, source, destination, clipboard, apply, stage } = ctx;
  const [first] = entries;
  const pasted = clipboard && clipboard.entries.length > 1 ? say('Paste Items') : say('Paste Item');
  const paste: MenuEntry[] =
    destination && (can('copy') || can('move'))
      ? [
          {
            label: pasted,
            shortcut: '⌘V',
            disabled: clipboard ? !can(clipboard.type) : !source.readClipboard,
            onSelect: ctx.paste,
          },
        ]
      : [];
  const list: MenuEntry[] = [];
  if (!first) {
    if (destination) {
      if (can('createDirectory'))
        list.push({
          label: say('New Folder'),
          icon: <KgxIcon name="folder" size={14} />,
          shortcut: '⇧⌘N',
          onSelect: () => ctx.create('createDirectory'),
        });
      if (can('createFile'))
        list.push({ label: say('New File'), onSelect: () => ctx.create('createFile') });
      list.push(...paste);
    }
    if (can('undo')) list.push({ label: say('Undo'), shortcut: '⌘Z', onSelect: ctx.undo });
    if (list.length) list.push('separator');
    list.push(
      { label: say('Get Info'), shortcut: '⌘I', onSelect: ctx.inspect },
      { label: say('Refresh'), shortcut: '⌘R', onSelect: ctx.refresh },
    );
    return list;
  }
  const open = entries.every(({ readOnly, inTrash }) => !readOnly && !inTrash);
  const thrown = entries.every(({ inTrash }) => inTrash);
  if (!thrown) list.push(...openWithMenu(ctx));
  if (thrown && can('restore'))
    list.push({ label: say('Put Back'), shortcut: '⌘⌫', onSelect: () => apply('restore') });
  if (open && can('trash'))
    list.push(
      {
        label: say('Move to Trash'),
        icon: <KgxIcon name="trash" size={14} />,
        shortcut: '⌘⌫',
        onSelect: () => apply('trash'),
      },
      'separator',
    );
  if ((thrown || open) && can('delete'))
    list.push({
      label: say('Delete Immediately…'),
      shortcut: '⌥⌘⌫',
      destructive: true,
      onSelect: () => ctx.discard('chosen'),
    });
  if (ctx.quickView)
    list.push({
      label: say('Quick View {entries}', { entries: namesOf(entries.slice(0, 1), say) }),
      icon: <KgxIcon name="eye" size={14} />,
      shortcut: 'Space',
      onSelect: ctx.quickView,
    });
  list.push({ label: say('Get Info'), shortcut: '⌘I', onSelect: ctx.inspect });
  if (open && entries.length === 1 && can('rename'))
    list.push({ label: say('Rename'), shortcut: 'F2', onSelect: ctx.rename });
  if (open && can('duplicate'))
    list.push({ label: say('Duplicate'), shortcut: '⌘D', onSelect: () => apply('duplicate') });
  if (!thrown && destination && can('compress'))
    list.push({
      label: say('Compress {entries}', { entries: namesOf(entries, say) }),
      onSelect: ctx.compress,
    });
  if (!thrown && destination && can('extract') && entries.every((one) => source.isArchive?.(one)))
    list.push({
      label: say('Extract {entries}', { entries: namesOf(entries, say) }),
      onSelect: ctx.extract,
    });
  if (open && destination && entries.length > 1 && can('move') && can('createDirectory'))
    list.push({
      label: say('New Folder with Selection ({count} Items)', { count: entries.length }),
      onSelect: ctx.gather,
    });
  if (!thrown && (can('copy') || can('move'))) list.push('separator');
  if (!thrown && can('copy'))
    list.push({ label: say('Copy'), shortcut: '⌘C', onSelect: () => stage('copy') });
  if (open && can('move'))
    list.push({ label: say('Cut'), shortcut: '⌘X', onSelect: () => stage('move') });
  list.push(...paste);
  if (!thrown && can('setTags') && source.tags?.length)
    list.push('separator', {
      type: 'custom',
      render: (dismiss) => (
        <Tags entries={entries} tags={source.tags ?? []} onTags={ctx.onTags} dismiss={dismiss} />
      ),
    });
  return list;
}
