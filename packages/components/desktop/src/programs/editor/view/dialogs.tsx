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
import { useTranslation, useLocalize } from '../../../locale/i18n.js';
import { shownName } from '../untitled.js';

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
  const localize = useLocalize();
  const t = useTranslation();
  const answer = ([label, act]: Answer, primary: boolean): React.ReactNode => (
    <Button
      variant={primary ? 'primary' : 'secondary'}
      onClick={() => {
        close();
        act();
      }}
    >
      {localize(label)}
    </Button>
  );
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={localize(title)}
      description={localize(text)}
      actions={
        <Row justify="end">
          {other && answer(other, false)}
          <Button onClick={close}>{t('Cancel')}</Button>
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
  const t = useTranslation();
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
      title={t('Go to Line')}
      description={t('Enter a line number between 1 and {max}.', { max })}
      actions={
        <Row justify="end">
          <Button onClick={close}>{t('Cancel')}</Button>
          <Button variant="primary" disabled={!valid} onClick={done}>
            {t('Go')}
          </Button>
        </Row>
      }
    >
      <Input
        autoFocus
        fullWidth
        aria-label={t('Line number')}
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
  const t = useTranslation();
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
      title={t('Insert Link')}
      actions={
        <Row justify="end">
          <Button onClick={close}>{t('Cancel')}</Button>
          <Button variant="primary" disabled={!valid} onClick={done}>
            {t('Apply')}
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
  const t = useTranslation();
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
      title={t('Rename Document')}
      description={t('Changing the extension automatically updates language detection.')}
      actions={
        <Row justify="end">
          <Button onClick={close}>{t('Cancel')}</Button>
          <Button variant="primary" disabled={name.trim() === ''} onClick={done}>
            {t('Rename')}
          </Button>
        </Row>
      }
    >
      <Input
        autoFocus
        fullWidth
        aria-label={t('Document name')}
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
  const localize = useLocalize();
  const t = useTranslation();
  const tab = session.activeTab();
  const stats = documentStats(tab.writer.state().draft.blocks);
  const rows: readonly (readonly [string, string])[] = [
    ['Name', shownName(tab, t)],
    ['Mode', t(tab.mode === 'rich' ? 'Rich Text' : tab.mode === 'code' ? 'Code' : 'Plain Text')],
    ['Format', tab.format.toUpperCase()],
    [
      'Language',
      tab.mode === 'rich' ? t('Formatted Document') : localize(languageLabel(tab.language)),
    ],
    ['Lines', String(stats.lines)],
    ['Paragraphs', String(stats.paragraphs)],
    ['Words', String(stats.words)],
    [
      'Characters',
      t('{count} ({bare} without spaces)', {
        count: stats.characters,
        bare: stats.nonWhitespace,
      }),
    ],
    ['Estimated Reading', t('~{count} min', { count: stats.readingMinutes })],
    ...(tab.path ? [['Location', tab.path] as const] : []),
  ];
  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={t('Document Info')}
      actions={
        <Row justify="end">
          <Button variant="primary" onClick={close}>
            {t('Done')}
          </Button>
        </Row>
      }
      style={{ layout: { width: px(360) } }}
    >
      <Stack gapPx={6}>
        {rows.map(([label, value]) => (
          <Row key={label} justify="between" align="center">
            <Text size={12.5} tone="secondary">
              {localize(label)}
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
  const t = useTranslation();
  const { preferences } = useEditorState(session);
  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={t('Editor Settings')}
      actions={
        <Row justify="end">
          <Button variant="primary" onClick={close}>
            {t('Done')}
          </Button>
        </Row>
      }
      style={{ layout: { width: px(440) } }}
    >
      <Form formStyle="grouped">
        <Section header={t('New Documents')}>
          <Picker<'rich' | 'plain'>
            label={t('Default format')}
            selection={preferences.defaultMode}
            options={[
              { value: 'rich', label: t('Rich Text') },
              { value: 'plain', label: t('Plain Text / Code') },
            ]}
            onSelectionChange={(defaultMode) => session.prefer({ defaultMode })}
          />
          <Picker<FontFamily>
            label={t('Rich text font')}
            selection={preferences.fontFamily}
            options={[
              { value: 'sans', label: t('System Sans') },
              { value: 'display', label: t('Display Serif') },
              { value: 'mono', label: t('Monospace') },
            ]}
            onSelectionChange={(fontFamily) => session.prefer({ fontFamily })}
          />
          <Slider
            label={t('Text size ({size} pt)', { size: preferences.fontSize })}
            value={preferences.fontSize}
            min={11}
            max={22}
            step={1}
            onChange={(fontSize) => session.prefer({ fontSize })}
          />
        </Section>
        <Section header={t('Code & Indentation')}>
          <Toggle
            label={t('Auto-detect code & Markdown')}
            isOn={preferences.autoDetectLanguage}
            onChange={(autoDetectLanguage) => session.prefer({ autoDetectLanguage })}
          />
          <Toggle
            label={t('Smart auto-indent on Enter')}
            isOn={preferences.smartIndent}
            onChange={(smartIndent) => session.prefer({ smartIndent })}
          />
          <Toggle
            label={t('Hanging indent on wrapped lines')}
            isOn={preferences.hangingIndentWrap}
            onChange={(hangingIndentWrap) => session.prefer({ hangingIndentWrap })}
          />
          <Toggle
            label={t('Auto-close brackets & quotes')}
            isOn={preferences.autoClosePairs}
            onChange={(autoClosePairs) => session.prefer({ autoClosePairs })}
          />
          <Toggle
            label={t('Line numbers')}
            isOn={preferences.lineNumbers}
            onChange={(lineNumbers) => session.prefer({ lineNumbers })}
          />
          <Toggle
            label={t('Indent guides')}
            isOn={preferences.indentGuides}
            onChange={(indentGuides) => session.prefer({ indentGuides })}
          />
          <Toggle
            label={t('Light paper in dark mode')}
            isOn={preferences.lightPaper}
            onChange={(lightPaper) => session.prefer({ lightPaper })}
          />
          <Toggle
            label={t('Synchronize Markdown split scroll')}
            isOn={preferences.syncScroll}
            onChange={(syncScroll) => session.prefer({ syncScroll })}
          />
          <Toggle
            label={t('Auto-save disk documents')}
            isOn={preferences.autoSave}
            onChange={(autoSave) => session.prefer({ autoSave })}
          />
        </Section>
      </Form>
    </AlertDialog>
  );
}

export function EditorDialogs({ session }: { readonly session: EditorSession }) {
  const t = useTranslation();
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
          title={t('Do you want to keep the changes in “{name}”?', {
            name: tab ? shownName(tab, t) : '',
          })}
          text={t('They are lost if you do not save them.')}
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
          title={t('“{name}” already exists. Do you want to replace it?', { name })}
          text={t('What is in it now is lost.')}
          close={close}
          done={['Replace', () => void session.writeTo(target)]}
        />
      );
    }
    case 'settings':
      return <SettingsDialog session={session} close={close} />;
  }
}
