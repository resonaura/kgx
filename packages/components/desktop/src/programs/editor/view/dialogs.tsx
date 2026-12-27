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
  Section,
  Slider,
  Stack,
  Text,
  Toggle,
} from '@kgx/ui';
import { isCaret } from '../model/choice.js';
import { languageLabel } from '../model/detect.js';
import { insertText } from '../model/edit.js';
import { documentStats } from '../model/outline.js';
import { withMark } from '../model/runs.js';
import { chosenMarks, restyle } from '../model/style.js';
import type { FontFamily } from '../model/types.js';
import type { EditorSession } from '../session.js';
import { OpenDiskDialog, SaveAsDialog } from './disk-dialogs.js';
import { useEditorState } from './parts.js';

type Answer = readonly [label: string, act: () => void];

/** Asks before something is lost. */
function Question({
  title,
  text,
  close,
  other,
  done,
}: {
  readonly title: string;
  readonly text: string;
  readonly close: () => void;
  readonly other?: Answer;
  readonly done: Answer;
}) {
  const answer = ([label, act]: Answer, primary: boolean): React.ReactNode => (
    <Button
      variant={primary ? 'primary' : 'secondary'}
      onClick={() => {
        close();
        act();
      }}
    >
      {label}
    </Button>
  );
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={title}
      description={text}
      actions={
        <Row justify="end">
          {other && answer(other, false)}
          <Button onClick={close}>Cancel</Button>
          {answer(done, true)}
        </Row>
      }
    />
  );
}

function GoToLineDialog({
  session,
  close,
}: {
  readonly session: EditorSession;
  readonly close: () => void;
}) {
  const max = session.activeTab().writer.state().draft.blocks.length;
  const [line, setLine] = React.useState('1');
  const num = Number.parseInt(line, 10);
  const valid = Number.isFinite(num) && num >= 1 && num <= max;
  const done = (): void => {
    if (!valid) return;
    close();
    session.goToLine(num);
  };
  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title="Go to Line"
      description={`Enter a line number between 1 and ${max}.`}
      actions={
        <Row justify="end">
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" disabled={!valid} onClick={done}>
            Go
          </Button>
        </Row>
      }
    >
      <Input
        autoFocus
        fullWidth
        aria-label="Line number"
        value={line}
        onChange={setLine}
        onSubmit={done}
      />
    </AlertDialog>
  );
}

function LinkDialog({
  session,
  close,
}: {
  readonly session: EditorSession;
  readonly close: () => void;
}) {
  const draft = session.activeTab().writer.state().draft;
  const before = chosenMarks(draft).link ?? '';
  const [url, setUrl] = React.useState(before);
  const full = /^[a-z][a-z\d+.-]*:/i.test(url) || url === '' ? url : `https://${url}`;
  const valid = full === '' ? before !== '' : /^https?:|^mailto:/i.test(full);
  const done = (): void => {
    if (!valid) return;
    close();
    session.act((now) => {
      const linked = restyle(now, (m) => withMark(m, 'link', full === '' ? undefined : full));
      return isCaret(now.choice) && full !== '' ? insertText(linked, full) : linked;
    });
  };
  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title="Insert Link"
      actions={
        <Row justify="end">
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" disabled={!valid} onClick={done}>
            Apply
          </Button>
        </Row>
      }
    >
      <Input
        autoFocus
        fullWidth
        aria-label="URL"
        placeholder="https://example.com"
        value={url}
        onChange={setUrl}
        onSubmit={done}
      />
    </AlertDialog>
  );
}

function RenameDialog({
  session,
  tabId,
  close,
}: {
  readonly session: EditorSession;
  readonly tabId: string;
  readonly close: () => void;
}) {
  const tab = session.state().tabs.find((t) => t.id === tabId);
  const [name, setName] = React.useState(tab?.name ?? '');
  const done = (): void => {
    if (name.trim() === '') return;
    close();
    void session.renameTab(tabId, name);
  };
  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title="Rename Document"
      description="Changing the extension automatically updates language detection."
      actions={
        <Row justify="end">
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" disabled={name.trim() === ''} onClick={done}>
            Rename
          </Button>
        </Row>
      }
    >
      <Input
        autoFocus
        fullWidth
        aria-label="Document name"
        value={name}
        onChange={setName}
        onSubmit={done}
      />
    </AlertDialog>
  );
}

function DocumentInfoDialog({
  session,
  close,
}: {
  readonly session: EditorSession;
  readonly close: () => void;
}) {
  const tab = session.activeTab();
  const stats = documentStats(tab.writer.state().draft.blocks);
  const rows: readonly (readonly [string, string])[] = [
    ['Name', tab.name],
    ['Mode', tab.mode === 'rich' ? 'Rich Text' : tab.mode === 'code' ? 'Code' : 'Plain Text'],
    ['Format', tab.format.toUpperCase()],
    ['Language', tab.mode === 'rich' ? 'Formatted Document' : languageLabel(tab.language)],
    ['Lines', String(stats.lines)],
    ['Paragraphs', String(stats.paragraphs)],
    ['Words', String(stats.words)],
    ['Characters', `${stats.characters} (${stats.nonWhitespace} without spaces)`],
    ['Estimated Reading', `~${stats.readingMinutes} min`],
    ...(tab.path ? [['Location', tab.path] as const] : []),
  ];
  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title="Document Info"
      actions={
        <Row justify="end">
          <Button variant="primary" onClick={close}>
            Done
          </Button>
        </Row>
      }
      style={{ layout: { width: px(360) } }}
    >
      <Stack gapPx={6}>
        {rows.map(([label, value]) => (
          <Row key={label} justify="between" align="center">
            <Text size={12.5} tone="secondary">
              {label}
            </Text>
            <Text
              size={12.5}
              weight={500}
              tone="primary"
              style={{ typography: { tabularNums: true } }}
            >
              {value}
            </Text>
          </Row>
        ))}
      </Stack>
    </AlertDialog>
  );
}

function SettingsDialog({
  session,
  close,
}: {
  readonly session: EditorSession;
  readonly close: () => void;
}) {
  const { preferences } = useEditorState(session);
  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title="Editor Settings"
      actions={
        <Row justify="end">
          <Button variant="primary" onClick={close}>
            Done
          </Button>
        </Row>
      }
      style={{ layout: { width: px(440) } }}
    >
      <Form formStyle="grouped">
        <Section header="New Documents">
          <Picker<'rich' | 'plain'>
            label="Default format"
            selection={preferences.defaultMode}
            options={[
              { value: 'rich', label: 'Rich Text' },
              { value: 'plain', label: 'Plain Text / Code' },
            ]}
            onSelectionChange={(defaultMode) => session.prefer({ defaultMode })}
          />
          <Picker<FontFamily>
            label="Rich text font"
            selection={preferences.fontFamily}
            options={[
              { value: 'sans', label: 'System Sans' },
              { value: 'display', label: 'Display Serif' },
              { value: 'mono', label: 'Monospace' },
            ]}
            onSelectionChange={(fontFamily) => session.prefer({ fontFamily })}
          />
          <Slider
            label={`Text size (${preferences.fontSize} pt)`}
            value={preferences.fontSize}
            min={11}
            max={22}
            step={1}
            onChange={(fontSize) => session.prefer({ fontSize })}
          />
        </Section>
        <Section header="Code & Indentation">
          <Toggle
            label="Auto-detect code & Markdown"
            isOn={preferences.autoDetectLanguage}
            onChange={(autoDetectLanguage) => session.prefer({ autoDetectLanguage })}
          />
          <Toggle
            label="Smart auto-indent on Enter"
            isOn={preferences.smartIndent}
            onChange={(smartIndent) => session.prefer({ smartIndent })}
          />
          <Toggle
            label="Hanging indent on wrapped lines"
            isOn={preferences.hangingIndentWrap}
            onChange={(hangingIndentWrap) => session.prefer({ hangingIndentWrap })}
          />
          <Toggle
            label="Auto-close brackets & quotes"
            isOn={preferences.autoClosePairs}
            onChange={(autoClosePairs) => session.prefer({ autoClosePairs })}
          />
          <Toggle
            label="Line numbers"
            isOn={preferences.lineNumbers}
            onChange={(lineNumbers) => session.prefer({ lineNumbers })}
          />
          <Toggle
            label="Indent guides"
            isOn={preferences.indentGuides}
            onChange={(indentGuides) => session.prefer({ indentGuides })}
          />
          <Toggle
            label="Light paper in dark mode"
            isOn={preferences.lightPaper}
            onChange={(lightPaper) => session.prefer({ lightPaper })}
          />
          <Toggle
            label="Synchronize Markdown split scroll"
            isOn={preferences.syncScroll}
            onChange={(syncScroll) => session.prefer({ syncScroll })}
          />
          <Toggle
            label="Auto-save disk documents"
            isOn={preferences.autoSave}
            onChange={(autoSave) => session.prefer({ autoSave })}
          />
        </Section>
      </Form>
    </AlertDialog>
  );
}

export function EditorDialogs({ session }: { readonly session: EditorSession }) {
  const state = useEditorState(session);
  const { dialog } = state;
  if (!dialog) return null;
  const close = (): void => {
    session.set({ dialog: null });
    session.focusEditor();
  };
  switch (dialog.kind) {
    case 'goto':
      return <GoToLineDialog session={session} close={close} />;
    case 'link':
      return <LinkDialog session={session} close={close} />;
    case 'rename':
      return <RenameDialog session={session} tabId={dialog.tabId} close={close} />;
    case 'info':
      return <DocumentInfoDialog session={session} close={close} />;
    case 'open-disk':
      return <OpenDiskDialog session={session} close={close} />;
    case 'save-as': {
      const tab = state.tabs.find(({ id }) => id === dialog.tabId);
      return tab ? (
        <SaveAsDialog session={session} tab={tab} thenClose={dialog.thenClose} close={close} />
      ) : null;
    }
    case 'close': {
      const { tabId } = dialog;
      const tab = state.tabs.find(({ id }) => id === tabId);
      return (
        <Question
          title={`Do you want to keep the changes in “${tab?.name ?? ''}”?`}
          text="They are lost if you do not save them."
          close={close}
          other={['Don’t Save', () => session.discardTab(tabId)]}
          done={['Save…', () => void session.save(tabId, true)]}
        />
      );
    }
    case 'replace': {
      const { target, name } = dialog;
      return (
        <Question
          title={`“${name}” already exists. Do you want to replace it?`}
          text="What is in it now is lost."
          close={close}
          done={['Replace', () => void session.writeTo(target)]}
        />
      );
    }
    case 'settings':
      return <SettingsDialog session={session} close={close} />;
  }
}
