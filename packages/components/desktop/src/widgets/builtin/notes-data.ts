/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as notesChange from '../../programs/notes/library/change.js';
import { ALL, type Note } from '../../programs/notes/library/types.js';
import { notesIn, placeName, titleOf } from '../../programs/notes/library/view.js';
import type { NotesSession } from '../../programs/notes/session.js';
import { blockText } from '../../programs/notes/text/runs.js';
import type { WidgetConfig } from '../sdk/types.js';

export interface NotesWidgetConfig extends WidgetConfig {
  readonly folder: string;
  readonly showCompleted: boolean;
}

export interface WidgetTaskItem {
  readonly noteId: string;
  readonly blockId: string;
  readonly text: string;
  readonly checked: boolean;
  readonly noteTitle: string;
}

export interface WidgetNoteSummary {
  readonly id: string;
  readonly title: string;
  readonly preview: string;
  readonly pinned: boolean;
}

export interface NotesWidgetData {
  readonly folderName: string;
  readonly totalNotes: number;
  readonly tasks: readonly WidgetTaskItem[];
  readonly notes: readonly WidgetNoteSummary[];
}

export function buildNotesData(
  session: NotesSession | undefined,
  config: NotesWidgetConfig,
  demo = true,
): NotesWidgetData {
  if (!session) {
    if (!demo) {
      return { folderName: 'All Notes', totalNotes: 0, tasks: [], notes: [] };
    }
    return {
      folderName: 'All Notes',
      totalNotes: 3,
      tasks: [
        {
          noteId: 'demo-1',
          blockId: 'b1',
          text: 'Review widget layout',
          checked: false,
          noteTitle: 'Roadmap',
        },
        {
          noteId: 'demo-1',
          blockId: 'b2',
          text: 'Check monochrome tint',
          checked: true,
          noteTitle: 'Roadmap',
        },
      ],
      notes: [
        { id: 'demo-1', title: 'Roadmap', preview: 'Review widget layout', pinned: true },
        {
          id: 'demo-2',
          title: 'Reading List',
          preview: 'Human Interface Guidelines',
          pinned: false,
        },
      ],
    };
  }
  const library = session.store.state();
  const place = config.folder || ALL;
  const folderName = place === ALL ? 'All Notes' : placeName(library, place);
  const listed = notesIn(library, place, session.now()).filter((n) => n.deleted === undefined);

  const tasks: WidgetTaskItem[] = [];
  const notes: WidgetNoteSummary[] = [];

  for (const note of listed) {
    const title = titleOf(note);
    const bodyPreview = note.sealed
      ? 'Locked Note'
      : (note.blocks
          .slice(1)
          .map((b) => (b.type === 'text' ? blockText(b).trim() : ''))
          .find(Boolean) ?? '');
    notes.push({ id: note.id, title, preview: bodyPreview, pinned: note.pinned });

    if (note.sealed) continue;
    for (const block of note.blocks) {
      if (block.type === 'text' && block.kind === 'check') {
        if (!config.showCompleted && block.checked) continue;
        const text = blockText(block).trim();
        if (!text) continue;
        tasks.push({
          noteId: note.id,
          blockId: block.id,
          text,
          checked: block.checked,
          noteTitle: title,
        });
      }
    }
  }

  return { folderName, totalNotes: listed.length, tasks, notes };
}

export function toggleNoteChecklistInBackground(
  session: NotesSession,
  noteId: string,
  blockId: string,
): boolean {
  const lib = session.store.state();
  const target: Note | undefined = lib.notes.find((n) => n.id === noteId);
  if (!target || target.sealed || target.deleted !== undefined) return false;
  let found = false;
  const nextBlocks = target.blocks.map((block) => {
    if (block.type === 'text' && block.id === blockId && block.kind === 'check') {
      found = true;
      return { ...block, checked: !block.checked };
    }
    return block;
  });
  if (!found) return false;
  session.store.set((current) => notesChange.write(current, noteId, nextBlocks, session.now()));
  return true;
}
