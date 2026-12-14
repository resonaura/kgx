/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  ArrowBigUp,
  ArrowBigUpDash,
  ArrowDown,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowRightToLine,
  ArrowUp,
  ArrowUpLeft,
  ChevronsDown,
  ChevronsUp,
  ChevronUp,
  CircleArrowOutUpLeft,
  Command,
  CornerDownLeft,
  Delete,
  LayoutGrid,
  Option,
  Space,
  type LucideIcon,
} from 'lucide-react';
import {
  colorToken,
  corners,
  insets,
  px,
  SolidMaterial,
  transparentColor,
  type SemanticColorToken,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { Box, Heading, Row, Text } from '../elements.js';
import { useIconProvider } from '../icons/context.js';
import { KgxIcon } from '../icons/lucide.js';
import type { SemanticIconName } from '../icons/types.js';

export type KbdKeyName =
  | 'command'
  | 'shift'
  | 'ctrl'
  | 'option'
  | 'alt'
  | 'win'
  | 'enter'
  | 'delete'
  | 'escape'
  | 'tab'
  | 'capslock'
  | 'up'
  | 'right'
  | 'down'
  | 'left'
  | 'pageup'
  | 'pagedown'
  | 'home'
  | 'end'
  | 'space';

interface KbdSymbolSpec {
  readonly icon: LucideIcon;
  readonly semanticName?: SemanticIconName;
  readonly fallback: string;
  readonly title: string;
}

const KBD_SYMBOLS: Readonly<Record<KbdKeyName, KbdSymbolSpec>> = {
  command: { icon: Command, fallback: 'Cmd', title: 'Command' },
  shift: { icon: ArrowBigUp, fallback: 'Shift', title: 'Shift' },
  ctrl: { icon: ChevronUp, semanticName: 'chevron-up', fallback: 'Ctrl', title: 'Control' },
  option: { icon: Option, fallback: 'Opt', title: 'Option' },
  alt: { icon: Option, fallback: 'Alt', title: 'Alt' },
  win: { icon: LayoutGrid, fallback: 'Win', title: 'Windows' },
  enter: { icon: CornerDownLeft, fallback: 'Enter', title: 'Enter' },
  delete: { icon: Delete, fallback: 'Del', title: 'Delete' },
  escape: { icon: CircleArrowOutUpLeft, fallback: 'Esc', title: 'Escape' },
  tab: { icon: ArrowRightToLine, fallback: 'Tab', title: 'Tab' },
  capslock: { icon: ArrowBigUpDash, fallback: 'Caps', title: 'Caps Lock' },
  up: { icon: ArrowUp, semanticName: 'arrow-up', fallback: 'Up', title: 'Up' },
  right: { icon: ArrowRight, fallback: 'Right', title: 'Right' },
  down: { icon: ArrowDown, semanticName: 'arrow-down', fallback: 'Down', title: 'Down' },
  left: { icon: ArrowLeft, fallback: 'Left', title: 'Left' },
  pageup: { icon: ChevronsUp, fallback: 'PgUp', title: 'Page Up' },
  pagedown: { icon: ChevronsDown, fallback: 'PgDn', title: 'Page Down' },
  home: { icon: ArrowUpLeft, fallback: 'Home', title: 'Home' },
  end: { icon: ArrowDownRight, fallback: 'End', title: 'End' },
  space: { icon: Space, fallback: 'Space', title: 'Space' },
};

const UNICODE_TO_KBD_KEY: Readonly<Record<string, KbdKeyName>> = {
  '⌘': 'command',
  '⇧': 'shift',
  '⌃': 'ctrl',
  '⌥': 'option',
  '⊞': 'win',
  '↵': 'enter',
  '⏎': 'enter',
  '⌫': 'delete',
  '⎋': 'escape',
  '⇥': 'tab',
  '⇪': 'capslock',
  '↑': 'up',
  '→': 'right',
  '↓': 'down',
  '←': 'left',
  '⇞': 'pageup',
  '⇟': 'pagedown',
  '↖': 'home',
  '↘': 'end',
  '␣': 'space',
};

function KbdSpan({
  title,
  className,
  style,
  children,
}: {
  readonly title?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text
      semantic="kbd"
      mono
      size={11.5}
      weight={500}
      tone="secondary"
      title={title}
      className={className}
      style={style}
    >
      {children}
    </Text>
  );
}

function KbdSymbolIcon({
  keyName,
  title,
  size = 11.5,
  className,
  style,
}: {
  readonly keyName: KbdKeyName;
  readonly title?: string;
  readonly size?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const provider = useIconProvider();
  const spec = KBD_SYMBOLS[keyName];
  const resolved =
    provider.resolve(`kbd-${keyName}`) ??
    (spec.semanticName ? provider.resolve(spec.semanticName) : undefined) ??
    spec.icon;
  const label = title ?? spec.title;
  if (!resolved) {
    return (
      <KbdSpan title={label} className={className} style={style}>
        {spec.fallback}
      </KbdSpan>
    );
  }
  return (
    <Box
      title={label}
      className={className}
      dataKind="kbd-symbol"
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          },
          typography: { color: colorToken('textSecondary') },
        },
        style,
      )}
    >
      <KgxIcon icon={resolved} size={size} strokeWidth={2} label={label} />
    </Box>
  );
}

function renderKbdTextContent(
  text: string,
  title?: string,
  className?: string,
  style?: UiStyleSpec,
): React.ReactNode {
  let hasSymbol = false;
  for (const ch of text) {
    if (UNICODE_TO_KBD_KEY[ch] !== undefined) {
      hasSymbol = true;
      break;
    }
  }
  if (!hasSymbol) {
    return (
      <KbdSpan title={title} className={className} style={style}>
        {text}
      </KbdSpan>
    );
  }
  const parts: React.ReactNode[] = [];
  let buffer = '';
  let idx = 0;
  for (const ch of text) {
    const mapped = UNICODE_TO_KBD_KEY[ch];
    if (mapped) {
      if (buffer.length > 0) {
        parts.push(
          <KbdSpan key={`t-${idx++}`} style={style}>
            {buffer}
          </KbdSpan>,
        );
        buffer = '';
      }
      parts.push(<KbdSymbolIcon key={`i-${idx++}`} keyName={mapped} title={title} style={style} />);
    } else {
      buffer += ch;
    }
  }
  if (buffer.length > 0) {
    parts.push(
      <KbdSpan key={`t-${idx++}`} style={style}>
        {buffer}
      </KbdSpan>,
    );
  }
  return parts.length === 1 ? parts[0] : parts;
}

export interface KbdProps {
  readonly id?: string;
  readonly variant?: 'default' | 'light';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function KbdRoot({
  id,
  variant = 'default',
  className,
  style,
  children,
}: KbdProps): React.ReactElement {
  return (
    <Row
      id={id}
      gapPx={3}
      align="center"
      className={className}
      dataKind="kbd"
      style={composeStyles(
        {
          layout: { display: 'inline-flex', padding: insets(2, 6), minHeight: px(20) },
          material: new SolidMaterial(
            variant === 'light' ? transparentColor : colorToken('surfaceSecondary'),
          ),
          corners: corners(5),
          border: { width: 1, style: 'solid', color: colorToken('border') },
          typography: {
            fontFamily: 'mono',
            size: 11.5,
            weight: 500,
            color: colorToken('textSecondary'),
          },
          selectNone: true,
        },
        style,
      )}
    >
      {typeof children === 'string' ? (
        renderKbdTextContent(children)
      ) : typeof children === 'number' ? (
        <KbdKey>{children}</KbdKey>
      ) : (
        children
      )}
    </Row>
  );
}

export function KbdAbbr({
  keyValue,
  title,
  className,
  style,
  children,
}: {
  readonly keyValue?: KbdKeyName;
  readonly title?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  if (children === undefined && keyValue) {
    return <KbdSymbolIcon keyName={keyValue} title={title} className={className} style={style} />;
  }
  const resolvedTitle = title ?? (keyValue ? KBD_SYMBOLS[keyValue].title : undefined);
  if (typeof children === 'string') {
    return <>{renderKbdTextContent(children, resolvedTitle, className, style)}</>;
  }
  return (
    <KbdSpan title={resolvedTitle} className={className} style={style}>
      {children}
    </KbdSpan>
  );
}

export function KbdKey({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  if (typeof children === 'string') {
    return <>{renderKbdTextContent(children, undefined, className, style)}</>;
  }
  return (
    <KbdSpan className={className} style={style}>
      {children}
    </KbdSpan>
  );
}

export const Kbd = Object.assign(KbdRoot, {
  Abbr: KbdAbbr,
  Key: KbdKey,
});

export type TypographyType =
  | 'display'
  | 'title-1'
  | 'title-2'
  | 'title-3'
  | 'title-4'
  | 'headline'
  | 'body'
  | 'callout'
  | 'subheadline'
  | 'footnote'
  | 'caption-1'
  | 'caption-2'
  | 'mono';

export type TypographyColor =
  'primary' | 'secondary' | 'muted' | 'accent' | 'success' | 'warning' | 'danger';

const TYPO_SPECS: Readonly<
  Record<
    TypographyType,
    {
      readonly size: number;
      readonly weight: 400 | 500 | 600 | 700;
      readonly lineHeight: number;
      readonly headingLevel?: 1 | 2 | 3 | 4 | 5;
      readonly mono?: boolean;
    }
  >
> = {
  display: { size: 34, weight: 700, lineHeight: 1.15, headingLevel: 1 },
  'title-1': { size: 28, weight: 700, lineHeight: 1.2, headingLevel: 1 },
  'title-2': { size: 22, weight: 600, lineHeight: 1.25, headingLevel: 2 },
  'title-3': { size: 18, weight: 600, lineHeight: 1.3, headingLevel: 3 },
  'title-4': { size: 15, weight: 600, lineHeight: 1.35, headingLevel: 4 },
  headline: { size: 15, weight: 600, lineHeight: 1.4 },
  body: { size: 14, weight: 400, lineHeight: 1.5 },
  callout: { size: 13.5, weight: 500, lineHeight: 1.45 },
  subheadline: { size: 13, weight: 400, lineHeight: 1.45 },
  footnote: { size: 12, weight: 400, lineHeight: 1.4 },
  'caption-1': { size: 11.5, weight: 500, lineHeight: 1.35 },
  'caption-2': { size: 10.5, weight: 400, lineHeight: 1.3 },
  mono: { size: 13, weight: 400, lineHeight: 1.45, mono: true },
};

const TYPO_COLOR: Readonly<Record<TypographyColor, SemanticColorToken>> = {
  primary: 'textPrimary',
  secondary: 'textSecondary',
  muted: 'textMuted',
  accent: 'accent',
  success: 'success',
  warning: 'warning',
  danger: 'critical',
};

export interface TypographyProps {
  readonly id?: string;
  readonly type?: TypographyType;
  readonly align?: 'left' | 'center' | 'right';
  readonly color?: TypographyColor;
  readonly weight?: 400 | 500 | 600 | 700;
  readonly truncate?: boolean;
  readonly maxLines?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly render?: (props: TypographyProps) => React.ReactElement;
  readonly children?: React.ReactNode;
}

/** Semantic typographic scale built on KGX `Heading` and `Text` primitives. */
export function Typography(props: TypographyProps): React.ReactElement {
  const {
    id,
    type = 'body',
    align,
    color = 'primary',
    weight,
    truncate = false,
    maxLines,
    className,
    style,
    render,
    children,
  } = props;
  if (render) return render(props);
  const spec = TYPO_SPECS[type];
  const merged = composeStyles(
    {
      typography: {
        size: spec.size,
        weight: weight ?? spec.weight,
        lineHeight: spec.lineHeight,
        color: colorToken(TYPO_COLOR[color]),
        ...(align ? { align } : {}),
        ...(truncate ? { truncate: true } : {}),
        ...(maxLines !== undefined ? { maxLines } : {}),
      },
    },
    style,
  );
  if (spec.headingLevel) {
    return (
      <Heading
        id={id}
        level={spec.headingLevel}
        size={spec.size}
        weight={weight ?? spec.weight}
        className={className}
        style={merged}
      >
        {children}
      </Heading>
    );
  }
  return (
    <Text
      id={id}
      size={spec.size}
      weight={weight ?? spec.weight}
      mono={spec.mono}
      className={className}
      style={merged}
    >
      {children}
    </Text>
  );
}
