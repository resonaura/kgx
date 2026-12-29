/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { Pressable, Stack, Text, TextInput } from '../../elements.js';
import { Popover } from '../../kit/picker/menu.js';
import { Button } from '../../kit/button.js';
import { useSay } from '../../provider/language.js';

export type RichTextCommand =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'code'
  | 'heading1'
  | 'heading2'
  | 'bulletList'
  | 'orderedList'
  | 'blockquote'
  | 'codeBlock'
  | 'link'
  | 'undo'
  | 'redo';

export interface RichTextEditorController {
  readonly value: string;
  readonly activeMarks: ReadonlySet<string>;
  readonly historyIndex: number;
  readonly historyLength: number;
  readonly isDisabled: boolean;
  readonly isReadOnly: boolean;
  readonly runCommand: (command: RichTextCommand | string, payload?: string) => void;
  readonly setValue: (next: string) => void;
  readonly isActive: (command: string) => boolean;
}

export const RichTextEditorContext = React.createContext<RichTextEditorController | null>(null);

export function useRichTextEditor(): RichTextEditorController | null {
  return React.useContext(RichTextEditorContext);
}

export function useRichTextEditorState<T>(
  selector: (editor: RichTextEditorController | null) => T,
): T {
  const editor = React.useContext(RichTextEditorContext);
  return selector(editor);
}

export function applyMarkdownCommand(text: string, command: string, payload?: string): string {
  switch (command) {
    case 'bold':
      return text ? `${text} **bold**` : '**bold**';
    case 'italic':
      return text ? `${text} *italic*` : '*italic*';
    case 'strike':
      return text ? `${text} ~~strike~~` : '~~strike~~';
    case 'code':
      return text ? `${text} \`code\`` : '`code`';
    case 'heading1':
      return text ? `${text}\n# ` : '# ';
    case 'heading2':
      return text ? `${text}\n## ` : '## ';
    case 'bulletList':
      return text ? `${text}\n- ` : '- ';
    case 'orderedList':
      return text ? `${text}\n1. ` : '1. ';
    case 'blockquote':
      return text ? `${text}\n> ` : '> ';
    case 'codeBlock':
      return text ? `${text}\n\`\`\`\n\n\`\`\`` : '```\n\n```';
    case 'link':
      return payload ? `${text}[link](${payload})` : `${text}[link](https://)`;
    default:
      return text;
  }
}

export function RichTextEditorToggleButton({
  command,
  isActive: explicitActive,
  onCommand,
  className,
  style,
  children,
}: {
  readonly command: RichTextCommand | string;
  readonly isActive?: boolean;
  readonly tooltip?: string;
  readonly onCommand?: (command: string) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const editor = React.useContext(RichTextEditorContext);
  const active = explicitActive ?? editor?.isActive(command) ?? false;
  return (
    <Pressable
      ariaPressed={active}
      disabled={editor?.isDisabled}
      className={className}
      onActivate={() => {
        editor?.runCommand(command);
        onCommand?.(command);
      }}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: px(28),
            height: px(28),
            padding: insets(0, 6),
          },
          material: new SolidMaterial(active ? colorToken('selectionHighlight') : transparentColor),
          corners: corners(6),
          border: { width: 0, style: 'none', color: transparentColor },
          typography: {
            size: 12.5,
            weight: 600,
            color: active ? colorToken('accent') : colorToken('textPrimary'),
          },
          cursor: editor?.isDisabled ? 'default' : 'pointer',
        },
        style,
      )}
    >
      {children}
    </Pressable>
  );
}

export function RichTextEditorActionButton({
  action,
  onCommand,
  className,
  style,
  children,
}: {
  readonly action: string;
  readonly tooltip?: string;
  readonly onCommand?: (action: string) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const editor = React.useContext(RichTextEditorContext);
  return (
    <Pressable
      disabled={editor?.isDisabled}
      className={className}
      onActivate={() => {
        editor?.runCommand(action);
        onCommand?.(action);
      }}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: px(28),
            height: px(28),
            padding: insets(0, 6),
          },
          material: new SolidMaterial(transparentColor),
          corners: corners(6),
          border: { width: 0, style: 'none', color: transparentColor },
          typography: { size: 12.5, weight: 500, color: colorToken('textPrimary') },
          cursor: editor?.isDisabled ? 'default' : 'pointer',
        },
        style,
      )}
    >
      {children}
    </Pressable>
  );
}

export function RichTextEditorCommandButton(props: {
  readonly command: string;
  readonly tooltip?: string;
  readonly onCommand?: (command: string) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return <RichTextEditorToggleButton {...props} />;
}

export function RichTextEditorLinkPopover({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const editor = React.useContext(RichTextEditorContext);
  const [open, setOpen] = React.useState(false);
  const [url, setUrl] = React.useState('');
  return (
    <Popover
      baseId="rte-link"
      open={open}
      minWidth={240}
      onOpenChange={setOpen}
      trigger={
        <Pressable
          onActivate={() => setOpen(!open)}
          style={{
            layout: { padding: insets(4, 8) },
            material: new SolidMaterial(transparentColor),
            border: { width: 0, style: 'none', color: transparentColor },
          }}
        >
          {children ?? (
            <Text size={12.5} weight={600}>
              {t('Link')}
            </Text>
          )}
        </Pressable>
      }
    >
      <Stack gapPx={8} style={{ layout: { padding: insets(8) } }}>
        <TextInput value={url} placeholder="https://example.com" onChange={setUrl} />
        <Button
          size="sm"
          variant="primary"
          onPress={() => {
            editor?.runCommand('link', url);
            setOpen(false);
          }}
        >
          {t('Apply')}
        </Button>
      </Stack>
    </Popover>
  );
}
