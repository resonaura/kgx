/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { useKgxUi } from '../../context.js';
import { Box, Pressable, Row, Stack, Text, TextArea } from '../../elements.js';
import { useControllable } from '../../kit/controllable.js';
import {
  applyMarkdownCommand,
  RichTextEditorActionButton,
  RichTextEditorCommandButton,
  RichTextEditorContext,
  RichTextEditorLinkPopover,
  RichTextEditorToggleButton,
  useRichTextEditor,
  useRichTextEditorState,
  type RichTextCommand,
  type RichTextEditorController,
} from './rich-text-controls.js';
import { useSay } from '../../provider/language.js';

export {
  RichTextEditorActionButton,
  RichTextEditorCommandButton,
  RichTextEditorLinkPopover,
  RichTextEditorToggleButton,
  useRichTextEditor,
  useRichTextEditorState,
  type RichTextCommand,
  type RichTextEditorController,
};

export interface RichTextEditorProps {
  readonly id?: string;
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (value: string) => void;
  readonly placeholder?: string;
  readonly maxLength?: number;
  readonly isDisabled?: boolean;
  readonly isReadOnly?: boolean;
  readonly variant?: 'primary' | 'secondary';
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function RichTextEditorRoot({
  id,
  value: controlledValue,
  defaultValue = '',
  onValueChange,
  placeholder,
  maxLength,
  variant = 'primary',
  'aria-label': ownAriaLabel,
  isDisabled = false,
  isReadOnly = false,
  className,
  style,
  children,
}: RichTextEditorProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Rich text editor');
  const { theme } = useKgxUi();
  const [value, setValueRaw] = useControllable(controlledValue, defaultValue, onValueChange);
  const [history, setHistory] = React.useState<string[]>(() => [defaultValue]);
  const [historyIndex, setHistoryIndex] = React.useState(0);
  const [activeMarks, setActiveMarks] = React.useState<Set<string>>(() => new Set());

  const commitValue = React.useCallback(
    (next: string) => {
      setValueRaw(next);
      setHistory((prev) => [...prev.slice(0, historyIndex + 1), next]);
      setHistoryIndex((i) => i + 1);
    },
    [historyIndex, setValueRaw],
  );

  const runCommand = React.useCallback(
    (command: string, payload?: string) => {
      if (isDisabled || isReadOnly) return;
      if (command === 'undo') {
        if (historyIndex > 0) {
          const prevVal = history[historyIndex - 1] ?? '';
          setHistoryIndex(historyIndex - 1);
          setValueRaw(prevVal);
        }
        return;
      }
      if (command === 'redo') {
        if (historyIndex < history.length - 1) {
          const nextVal = history[historyIndex + 1] ?? '';
          setHistoryIndex(historyIndex + 1);
          setValueRaw(nextVal);
        }
        return;
      }
      setActiveMarks((prev) => {
        const next = new Set(prev);
        if (next.has(command)) next.delete(command);
        else next.add(command);
        return next;
      });
      commitValue(applyMarkdownCommand(value, command, payload));
    },
    [commitValue, history, historyIndex, isDisabled, isReadOnly, setValueRaw, value],
  );

  const controller: RichTextEditorController = {
    value,
    activeMarks,
    historyIndex,
    historyLength: history.length,
    isDisabled,
    isReadOnly,
    runCommand,
    setValue: commitValue,
    isActive: (cmd) => activeMarks.has(cmd),
  };

  return (
    <RichTextEditorContext.Provider value={controller}>
      <Stack
        id={id}
        role="region"
        ariaLabel={ariaLabel}
        gapPx={0}
        className={className}
        dataKind="rich-text-editor"
        style={composeStyles(
          {
            layout: { width: pct(100), overflow: 'hidden' },
            material: new SolidMaterial(
              variant === 'secondary' ? colorToken('surfaceSecondary') : colorToken('card'),
            ),
            corners: corners(theme.palette.radii.card),
            border: { width: 1, style: 'solid', color: colorToken('border') },
            opacity: isDisabled ? 0.55 : 1,
          },
          style,
        )}
      >
        {children ?? (
          <>
            <RichTextEditorBubbleMenu>
              <RichTextEditorToggleButton command="bold">B</RichTextEditorToggleButton>
              <RichTextEditorToggleButton command="italic">I</RichTextEditorToggleButton>
              <RichTextEditorToggleButton command="strike">S</RichTextEditorToggleButton>
              <RichTextEditorToggleButton command="code">{'</>'}</RichTextEditorToggleButton>
              <RichTextEditorToggleButton command="heading1">H1</RichTextEditorToggleButton>
              <RichTextEditorToggleButton command="bulletList">
                {t('List')}
              </RichTextEditorToggleButton>
              <RichTextEditorLinkPopover />
              <RichTextEditorActionButton action="undo">{t('Undo')}</RichTextEditorActionButton>
              <RichTextEditorActionButton action="redo">{t('Redo')}</RichTextEditorActionButton>
            </RichTextEditorBubbleMenu>
            <RichTextEditorContent placeholder={placeholder} />
            <RichTextEditorCharacterCount maxLength={maxLength} showWords />
          </>
        )}
      </Stack>
    </RichTextEditorContext.Provider>
  );
}

export function RichTextEditorContent({
  placeholder: ownPlaceholder,
  rows = 6,
  className,
  style,
}: {
  readonly placeholder?: string;
  readonly rows?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const t = useSay();
  const placeholder = ownPlaceholder ?? t('Write something…');
  const editor = React.useContext(RichTextEditorContext);
  return (
    <Box
      className={className}
      dataKind="rich-text-editor-content"
      style={composeStyles({ layout: { padding: insets(10, 12) } }, style)}
    >
      <TextArea
        value={editor?.value ?? ''}
        placeholder={placeholder}
        rows={rows}
        disabled={editor?.isDisabled}
        readOnly={editor?.isReadOnly}
        onChange={(next) => editor?.setValue(next)}
        style={{
          layout: { width: pct(100) },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          typography: { size: 13.5, color: colorToken('textPrimary') },
        }}
      />
    </Box>
  );
}

export function RichTextEditorBubbleMenu({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      gapPx={4}
      align="center"
      wrap
      className={className}
      dataKind="rich-text-editor-toolbar"
      style={composeStyles(
        {
          layout: { padding: insets(6, 10) },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          border: {
            width: 0,
            style: 'solid',
            color: transparentColor,
            sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
          },
        },
        style,
      )}
    >
      {children}
    </Row>
  );
}

export function RichTextEditorSuggestionMenu({
  items = [],
  onSelect,
  emptyContent = 'No matches',
}: {
  readonly char?: string;
  readonly items?: readonly { readonly id: string; readonly label: string }[];
  readonly onSelect?: (item: { readonly id: string; readonly label: string }) => void;
  readonly emptyContent?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack
      gapPx={2}
      style={{
        layout: { padding: insets(6) },
        material: new SolidMaterial(colorToken('surfaceElevated')),
        corners: corners(8),
        border: { width: 1, style: 'solid', color: colorToken('border') },
      }}
    >
      {items.length === 0 ? (
        <Text size={12} tone="muted">
          {emptyContent}
        </Text>
      ) : (
        items.map((item) => (
          <Pressable
            key={item.id}
            onActivate={() => onSelect?.(item)}
            style={{
              layout: { padding: insets(6, 8) },
              material: new SolidMaterial(transparentColor),
              border: { width: 0, style: 'none', color: transparentColor },
              cursor: 'pointer',
            }}
          >
            <Text size={13} tone="primary">
              {item.label}
            </Text>
          </Pressable>
        ))
      )}
    </Stack>
  );
}

export function RichTextEditorCharacterCount({
  maxLength,
  showWords = false,
  className,
  style,
}: {
  readonly maxLength?: number;
  readonly showWords?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const t = useSay();
  const editor = React.useContext(RichTextEditorContext);
  const text = editor?.value ?? '';
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return (
    <Row
      justify="end"
      gapPx={10}
      className={className}
      style={composeStyles(
        {
          layout: { padding: insets(6, 12) },
          border: {
            width: 0,
            style: 'solid',
            color: transparentColor,
            sides: { top: { width: 1, color: colorToken('borderSubtle') } },
          },
        },
        style,
      )}
    >
      {showWords && (
        <Text mono size={11.5} tone="muted">
          {t('{words} words', { words })}
        </Text>
      )}
      <Text mono size={11.5} tone={maxLength && text.length > maxLength ? 'critical' : 'muted'}>
        {text.length}
        {maxLength !== undefined ? ` / ${maxLength}` : t(' chars')}
      </Text>
    </Row>
  );
}

export const RichTextEditor = Object.assign(RichTextEditorRoot, {
  ToggleButton: RichTextEditorToggleButton,
  ActionButton: RichTextEditorActionButton,
  CommandButton: RichTextEditorCommandButton,
  LinkPopover: RichTextEditorLinkPopover,
  Content: RichTextEditorContent,
  BubbleMenu: RichTextEditorBubbleMenu,
  FloatingMenu: RichTextEditorBubbleMenu,
  SuggestionMenu: RichTextEditorSuggestionMenu,
  CharacterCount: RichTextEditorCharacterCount,
});
