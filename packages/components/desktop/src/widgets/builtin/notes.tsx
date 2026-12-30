/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken, GradientMaterial, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, Row, Stack, Text } from '@kgx/ui';
import * as React from 'react';
import { linkTo } from '../../programs/links.js';
import { ALL } from '../../programs/notes/library/types.js';
import type { NotesSession } from '../../programs/notes/session.js';
import {
  WIDGET_CORNER_RADIUS,
  type WidgetProvider,
  type WidgetRenderContext,
} from '../sdk/types.js';
import { WidgetLink, WidgetToggle } from '../view/controls.js';
import {
  buildNotesData,
  toggleNoteChecklistInBackground,
  type NotesWidgetConfig,
  type NotesWidgetData,
  type WidgetNoteSummary,
  type WidgetTaskItem,
} from './notes-data.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';

export type { NotesWidgetConfig } from './notes-data.js';

const NOTES_AMBER = rgba(232, 168, 22);

/** The corners of the card, for what reaches into them: a native window cuts nothing round. */
const SMOOTH = { shape: 'superellipse', exponent: 1.6 } as const;

function TaskRow({
  task,
  context,
  showRule,
  showSource,
}: {
  readonly task: WidgetTaskItem;
  readonly context: WidgetRenderContext<NotesWidgetData, NotesWidgetConfig>;
  readonly showRule: boolean;
  readonly showSource: boolean;
}): React.ReactElement {
  const t = useTranslation();
  return (
    <Row
      gapPx={8}
      align="center"
      style={{
        layout: {
          width: pct(100),
          padding: insets(6, 0),
          minHeight: px(28),
        },
        ...(showRule
          ? {
              border: {
                width: 0,
                style: 'solid',
                color: rgba(0, 0, 0, 0),
                sides: { top: { width: 1, color: colorToken('borderSubtle') } },
              },
            }
          : {}),
      }}
    >
      <WidgetToggle
        context={context}
        checked={task.checked}
        intentId="toggle-task"
        payload={{ noteId: task.noteId, blockId: task.blockId }}
        label={t(task.checked ? 'Uncheck {name}' : 'Check {name}', { name: task.text })}
        accentColor={NOTES_AMBER}
      />
      <WidgetLink
        context={context}
        uri={linkTo('note', task.noteId)}
        label={t('Open note {name}', { name: task.noteTitle })}
        style={{
          layout: {
            flexGrow: 1,
            minWidth: px(0),
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            gap: px(8),
          },
        }}
      >
        <Text
          size={13}
          weight={task.checked ? 400 : 500}
          tone={task.checked ? 'muted' : 'primary'}
          style={{
            layout: { flexGrow: 1, minWidth: px(0) },
            typography: {
              truncate: true,
              ...(task.checked ? { decoration: 'line-through' as const } : {}),
            },
          }}
        >
          {task.text}
        </Text>
        {showSource && (
          <Text
            size={10.5}
            tone="muted"
            style={{ layout: { flexShrink: 0, maxWidth: px(84) }, typography: { truncate: true } }}
          >
            {task.noteTitle}
          </Text>
        )}
      </WidgetLink>
    </Row>
  );
}

function NoteSummaryRow({
  note,
  context,
  showRule,
}: {
  readonly note: WidgetNoteSummary;
  readonly context: WidgetRenderContext<NotesWidgetData, NotesWidgetConfig>;
  readonly showRule: boolean;
}): React.ReactElement {
  const t = useTranslation();
  return (
    <WidgetLink
      context={context}
      uri={linkTo('note', note.id)}
      label={t('Open note {name}', { name: note.title })}
      style={{
        layout: {
          width: pct(100),
          padding: insets(6, 0),
          gap: px(1),
        },
        ...(showRule
          ? {
              border: {
                width: 0,
                style: 'solid',
                color: rgba(0, 0, 0, 0),
                sides: { top: { width: 1, color: colorToken('borderSubtle') } },
              },
            }
          : {}),
      }}
    >
      <Text
        size={13}
        weight={500}
        tone="primary"
        style={{ typography: { truncate: true, lineHeight: 1.2 } }}
      >
        {note.title}
      </Text>
      {note.preview !== '' && (
        <Text
          size={11}
          tone="secondary"
          style={{ typography: { truncate: true, lineHeight: 1.2 } }}
        >
          {note.preview}
        </Text>
      )}
    </WidgetLink>
  );
}

function NotesWidgetView({
  context,
}: {
  readonly context: WidgetRenderContext<NotesWidgetData, NotesWidgetConfig>;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { data, family } = context;
  const mono = context.renderingMode === 'monochrome';

  const headerMaterial = mono
    ? new SolidMaterial(colorToken('textPrimary', 0.08))
    : new GradientMaterial(
        [
          { offset: 0, color: rgba(255, 214, 10) },
          { offset: 1, color: rgba(255, 195, 0) },
        ],
        180,
        'linear',
      );
  const headerInk = mono ? colorToken('textPrimary') : rgba(255, 255, 255, 0.96);
  const headerCountInk = mono ? colorToken('textSecondary') : rgba(255, 255, 255, 0.8);

  const tasks = data.tasks;
  const notes = data.notes;
  const showMediumSplit = family === 'medium' && tasks.length > 0 && notes.length > 0;

  return (
    <Stack gapPx={0} align="stretch" style={{ layout: { width: pct(100), height: pct(100) } }}>
      {/* Full-bleed warm golden top header bar. */}
      <WidgetLink
        context={context}
        label={t('Open Notes ({name})', { name: localize(data.folderName) })}
        style={{
          layout: {
            width: pct(100),
            height: px(40),
            padding: insets(0, 14),
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            flexShrink: 0,
          },
          corners: {
            topLeft: WIDGET_CORNER_RADIUS,
            topRight: WIDGET_CORNER_RADIUS,
            bottomLeft: 0,
            bottomRight: 0,
            ...SMOOTH,
          },
          material: headerMaterial,
          border: {
            width: 0,
            style: 'solid',
            color: rgba(0, 0, 0, 0),
            sides: {
              bottom: {
                width: 1,
                color: mono ? colorToken('borderSubtle') : rgba(164, 120, 12, 0.25),
              },
            },
          },
        }}
      >
        <Row gapPx={6} align="center" style={{ layout: { minWidth: px(0) } }}>
          <KgxIcon name="folder" size={13} color={headerInk} />
          <Text size={13} weight={700} style={{ typography: { color: headerInk, truncate: true } }}>
            {localize(data.folderName)}
          </Text>
        </Row>
        <Text
          size={12}
          weight={600}
          style={{ typography: { color: headerCountInk, tabularNums: true } }}
        >
          {String(data.totalNotes)}
        </Text>
      </WidgetLink>

      {/* Crisp ruled paper body */}
      <Box
        style={{
          layout: {
            flexGrow: 1,
            minHeight: px(0),
            width: pct(100),
            padding: insets(4, 14, 8, 14),
            display: 'flex',
            direction: 'column',
            overflow: 'hidden',
          },
          corners: {
            topLeft: 0,
            topRight: 0,
            bottomLeft: WIDGET_CORNER_RADIUS,
            bottomRight: WIDGET_CORNER_RADIUS,
            ...SMOOTH,
          },
          material: mono
            ? undefined
            : new GradientMaterial(
                [
                  { offset: 0, color: context.dark ? rgba(48, 48, 50) : rgba(255, 255, 253) },
                  { offset: 1, color: context.dark ? rgba(38, 38, 40) : rgba(246, 246, 244) },
                ],
                180,
                'linear',
              ),
        }}
      >
        {showMediumSplit ? (
          <Row gapPx={12} align="stretch" style={{ layout: { width: pct(100), height: pct(100) } }}>
            <Stack gapPx={0} align="stretch" style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
              {tasks.slice(0, 4).map((task, idx) => (
                <TaskRow
                  key={`${task.noteId}:${task.blockId}`}
                  task={task}
                  context={context}
                  showRule={idx > 0}
                  showSource={false}
                />
              ))}
            </Stack>
            <Box
              ariaHidden
              style={{
                layout: { width: px(1), height: pct(100), flexShrink: 0 },
                material: new SolidMaterial(colorToken('borderSubtle')),
              }}
            />
            <Stack gapPx={0} align="stretch" style={{ layout: { width: px(136), flexShrink: 0 } }}>
              {notes.slice(0, 3).map((note, idx) => (
                <NoteSummaryRow key={note.id} note={note} context={context} showRule={idx > 0} />
              ))}
            </Stack>
          </Row>
        ) : tasks.length > 0 ? (
          <Stack gapPx={0} align="stretch" style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
            {tasks.slice(0, family === 'large' ? 5 : 4).map((task, idx) => (
              <TaskRow
                key={`${task.noteId}:${task.blockId}`}
                task={task}
                context={context}
                showRule={idx > 0}
                showSource={family !== 'small'}
              />
            ))}
            {family === 'large' && notes.length > 0 && (
              <Stack
                gapPx={0}
                align="stretch"
                style={{
                  layout: { padding: insets(8, 0, 0, 0), margin: insets(4, 0, 0, 0) },
                  border: {
                    width: 0,
                    style: 'solid',
                    color: rgba(0, 0, 0, 0),
                    sides: { top: { width: 1, color: colorToken('borderSubtle') } },
                  },
                }}
              >
                <Text
                  size={10}
                  weight={700}
                  tone="muted"
                  style={{
                    layout: { padding: insets(0, 0, 2, 0) },
                    typography: { letterSpacing: 0.5 },
                  }}
                >
                  {t('RECENT NOTES')}
                </Text>
                {notes.slice(0, 3).map((note, idx) => (
                  <NoteSummaryRow key={note.id} note={note} context={context} showRule={idx > 0} />
                ))}
              </Stack>
            )}
          </Stack>
        ) : (
          <Stack gapPx={0} align="stretch" style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
            {notes.slice(0, family === 'large' ? 6 : 3).map((note, idx) => (
              <NoteSummaryRow key={note.id} note={note} context={context} showRule={idx > 0} />
            ))}
          </Stack>
        )}
      </Box>
    </Stack>
  );
}

/**
 * Reference built-in Notes & Checklists widget (golden top header + ruled
 * paper rows, circular background task checkboxes, and per-note deep links).
 */
export function createNotesWidgetProvider(
  session?: NotesSession,
  options?: { readonly demo?: boolean },
): WidgetProvider<NotesWidgetData, NotesWidgetConfig> {
  const demo = options?.demo !== false;
  return {
    manifest: {
      id: 'com.kazumigx.yuzuos.notes.checklist',
      appId: 'notes',
      appName: 'Notes',
      displayName: 'Notes & Checklists',
      description: 'Check off tasks in place and jump straight into your notes.',
      supportedFamilies: ['small', 'medium', 'large'],
      edgeToEdge: true,
      refreshPolicy: { intervalSeconds: 300, pushEnabled: true, throttleWhenHidden: true },
      intents: [{ id: 'toggle-task', title: 'Toggle Checklist Item' }],
      configurationSchema: {
        fields: [
          {
            key: 'folder',
            label: 'Folder',
            type: 'dynamicOptions',
            defaultValue: ALL,
            queryKey: 'folders',
            emptyLabel: 'All Notes',
          },
          {
            key: 'showCompleted',
            label: 'Show Completed Items',
            type: 'boolean',
            defaultValue: true,
          },
        ],
      },
    },
    placeholder: (_family, config) => buildNotesData(session, config, demo),
    getTimeline: ({ config, now }) => ({
      entries: [{ date: now, data: buildNotesData(session, config, demo) }],
      policy: 'never',
    }),
    subscribe: session ? (onInvalidate) => session.store.subscribe(onInvalidate) : undefined,
    loadOptions: async (queryKey) => {
      if (queryKey !== 'folders' || !session) {
        return [{ value: ALL, label: 'All Notes' }];
      }
      const folders = session.store.state().folders.filter((f) => !f.rule);
      return [
        { value: ALL, label: 'All Notes' },
        ...folders.map((f) => ({ value: f.id, label: f.name })),
      ];
    },
    performIntent: (request) => {
      if (request.intentId !== 'toggle-task' || !session) {
        return { ok: false, message: 'Notes session unavailable.', reloadTimeline: false };
      }
      const noteId = String(request.payload?.noteId ?? '');
      const blockId = String(request.payload?.blockId ?? '');
      const ok = toggleNoteChecklistInBackground(session, noteId, blockId);
      return { ok, reloadTimeline: true };
    },
    render: (context) => <NotesWidgetView context={context} />,
  };
}
