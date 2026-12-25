/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import {
  AlertDialog,
  Button,
  Form,
  Input,
  Picker,
  Row,
  SecureField,
  Section,
  Slider,
  Stack,
  Text,
  Toggle,
} from '@kgx/ui';
import { isLink } from '../library/read.js';
import { RULES, SORTS, type Rule } from '../library/types.js';
import { allTags, placeName, titleOf } from '../library/view.js';
import { SORT_NAMES } from '../menus.js';
import type { Dialog, NotesSession } from '../session.js';
import { withMark } from '../text/runs.js';
import { chosenMarks, restyle } from '../text/style.js';
import { isCaret } from '../text/choice.js';
import { insertText } from '../text/edit.js';
import { useLibrary, useView } from './parts.js';

interface AskProps {
  readonly title: string;
  readonly description?: string;
  readonly confirm: string;
  readonly destructive?: boolean;
  readonly disabled?: boolean;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
  readonly children?: React.ReactNode;
}

function Ask(props: AskProps) {
  const { title, description, confirm, destructive, disabled, onConfirm, onClose, children } =
    props;
  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      description={description}
      actions={
        <Row justify="end">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            destructive={destructive}
            disabled={disabled}
            onClick={onConfirm}
          >
            {confirm}
          </Button>
        </Row>
      }
    >
      {children}
    </AlertDialog>
  );
}

interface PartProps<Kind extends Dialog['kind']> {
  readonly session: NotesSession;
  readonly dialog: Extract<Dialog, { kind: Kind }>;
  readonly close: () => void;
}

function Name({ session, dialog, close }: PartProps<'folder' | 'rename'>) {
  const before = dialog.kind === 'rename' ? placeName(session.store.state(), dialog.folder) : '';
  const [name, setName] = React.useState(before);
  const done = (): void => {
    if (name.trim() === '') return;
    close();
    if (dialog.kind === 'rename') session.renameFolder(dialog.folder, name);
    else session.addFolder(name, undefined, dialog.move);
  };
  return (
    <Ask
      title={dialog.kind === 'rename' ? 'Rename Folder' : 'New Folder'}
      confirm={dialog.kind === 'rename' ? 'Rename' : 'Create'}
      disabled={name.trim() === ''}
      onConfirm={done}
      onClose={close}
    >
      <Input
        autoFocus
        fullWidth
        aria-label="Name"
        placeholder="Name"
        value={name}
        onChange={setName}
        onSubmit={done}
      />
    </Ask>
  );
}

const RULE_NAMES: Readonly<Record<(typeof RULES)[number], string>> = {
  recent: 'Edited in the last 7 days',
  checklists: 'With a checklist',
  attachments: 'With attachments',
  pinned: 'Pinned',
  locked: 'Locked',
};

function Smart({ session, close }: PartProps<'smart'>) {
  const [name, setName] = React.useState('');
  const [rule, setRule] = React.useState<string>('recent');
  const options = [
    ...RULES.map((id) => ({ value: id as string, label: RULE_NAMES[id], rule: id as Rule })),
    ...allTags(session.store.state()).map((tag) => ({
      value: `tag:${tag}`,
      label: `With #${tag}`,
      rule: `tag:${tag}` as const,
    })),
  ];
  const picked = options.find(({ value }) => value === rule);
  const done = (): void => {
    if (!picked) return;
    close();
    session.addFolder(name.trim() || picked.label, picked.rule);
  };
  return (
    <Ask
      title="New Smart Folder"
      description="It gathers the notes that fit, from all folders."
      confirm="Create"
      onConfirm={done}
      onClose={close}
    >
      <Stack gapPx={10}>
        <Input
          autoFocus
          fullWidth
          aria-label="Name"
          placeholder={picked?.label ?? 'Name'}
          value={name}
          onChange={setName}
          onSubmit={done}
        />
        <Picker label="Notes" selection={rule} options={options} onSelectionChange={setRule} />
      </Stack>
    </Ask>
  );
}

function Lock({ session, dialog, close }: PartProps<'lock'>) {
  const [first, setFirst] = React.useState('');
  const [second, setSecond] = React.useState('');
  const fits = first !== '' && first === second;
  const done = (): void => {
    if (!fits) return;
    close();
    void session.lock(dialog.note, first);
  };
  return (
    <Ask
      title="Lock Note"
      description="The text is encrypted with this password. Nobody can open the note without it, and there is no way to get it back. The title stays readable, and so do attached files."
      confirm="Lock"
      disabled={!fits}
      onConfirm={done}
      onClose={close}
    >
      <Stack gapPx={8}>
        <SecureField autoFocus autoComplete="new-password" value={first} onChange={setFirst} />
        <SecureField
          aria-label="Repeat Password"
          placeholder="Repeat Password"
          autoComplete="new-password"
          value={second}
          onChange={setSecond}
          onSubmit={done}
        />
      </Stack>
    </Ask>
  );
}

function Link({ session, close }: PartProps<'link'>) {
  const draft = session.writer()?.state().draft;
  const before = draft ? (chosenMarks(draft).link ?? '') : '';
  const [url, setUrl] = React.useState(before);
  const whole = /^[a-z][a-z\d+.-]*:/i.test(url) || url === '' ? url : `https://${url}`;
  const fits = whole === '' ? before !== '' : isLink(whole);
  const done = (): void => {
    if (!fits) return;
    close();
    session.act((now) => {
      const linked = restyle(now, (marks) =>
        withMark(marks, 'link', whole === '' ? undefined : whole),
      );
      return isCaret(now.choice) && whole !== '' ? insertText(linked, whole) : linked;
    });
  };
  return (
    <Ask title="Link" confirm="OK" disabled={!fits} onConfirm={done} onClose={close}>
      <Input
        autoFocus
        fullWidth
        aria-label="Address"
        placeholder="example.com"
        value={url}
        onChange={setUrl}
        onSubmit={done}
      />
    </Ask>
  );
}

const FIRSTS = [
  { value: 'title', label: 'Title' },
  { value: 'heading', label: 'Heading' },
  { value: 'body', label: 'Body' },
] as const;

function Settings({ session, close }: PartProps<'settings'>) {
  const { preferences } = useLibrary(session);
  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title="Notes Settings"
      actions={
        <Row justify="end">
          <Button variant="primary" onClick={close}>
            Done
          </Button>
        </Row>
      }
      style={{ layout: { width: px(400) } }}
    >
      <Form formStyle="grouped">
        <Section>
          <Picker
            label="Sort notes by"
            selection={preferences.sort}
            options={SORTS.map((value) => ({ value, label: SORT_NAMES[value] }))}
            onSelectionChange={(sort) => session.prefer({ sort })}
          />
          <Picker
            label="New notes start with"
            selection={preferences.first}
            options={FIRSTS}
            onSelectionChange={(first) => session.prefer({ first })}
          />
          <Toggle
            label="Group notes by date"
            isOn={preferences.grouped}
            onIsOnChange={(grouped) => session.prefer({ grouped })}
          />
          <Toggle
            label="Move checked items to the bottom"
            isOn={preferences.sortChecked}
            onIsOnChange={(sortChecked) => session.prefer({ sortChecked })}
          />
          <Slider
            label="Text size"
            min={11}
            max={24}
            step={1}
            value={preferences.size}
            onChange={(size) => session.prefer({ size: Math.round(size) })}
          />
          <Toggle
            label="Light background for notes in the dark"
            isOn={preferences.lightPaper}
            onIsOnChange={(lightPaper) => session.prefer({ lightPaper })}
          />
        </Section>
      </Form>
    </AlertDialog>
  );
}

function Sure({ session, dialog, close }: PartProps<'remove-folder' | 'delete' | 'empty'>) {
  const library = session.store.state();
  const [title, description, confirm, act] = ((): readonly [string, string, string, () => void] => {
    switch (dialog.kind) {
      case 'remove-folder': {
        const { folder } = dialog;
        return [
          `Delete “${placeName(library, folder)}”?`,
          'Its notes go to Recently Deleted for 30 days.',
          'Delete',
          () => session.removeFolder(folder),
        ];
      }
      case 'delete': {
        const note = session.note(dialog.note);
        return [
          `Delete “${note ? titleOf(note).slice(0, 60) : ''}” for good?`,
          'It cannot come back.',
          'Delete',
          () => session.remove(dialog.note, true),
        ];
      }
      default:
        return [
          'Delete all notes in Recently Deleted?',
          'They cannot come back.',
          'Delete All',
          () => session.emptyTrash(),
        ];
    }
  })();
  return (
    <Ask
      destructive
      title={title}
      description={description}
      confirm={confirm}
      onConfirm={() => {
        close();
        act();
      }}
      onClose={close}
    />
  );
}

/** What the program asks at the moment. */
export function Dialogs({ session }: { readonly session: NotesSession }) {
  const { dialog, notice } = useView(session);
  const close = (): void => session.set({ dialog: null });
  const props = { session, close };
  switch (dialog?.kind) {
    case 'folder':
    case 'rename':
      return <Name {...props} dialog={dialog} />;
    case 'smart':
      return <Smart {...props} dialog={dialog} />;
    case 'link':
      return <Link {...props} dialog={dialog} />;
    case 'settings':
      return <Settings {...props} dialog={dialog} />;
    case 'lock':
      return <Lock {...props} dialog={dialog} />;
    case 'remove-folder':
    case 'delete':
    case 'empty':
      return <Sure {...props} dialog={dialog} />;
    default:
  }
  if (notice === null) return null;
  const dismiss = (): void => session.set({ notice: null });
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) dismiss();
      }}
      title="Notes"
      actions={
        <Row justify="end">
          <Button variant="primary" onClick={dismiss}>
            OK
          </Button>
        </Row>
      }
    >
      <Text size={13}>{notice}</Text>
    </AlertDialog>
  );
}
