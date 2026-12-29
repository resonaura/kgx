/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
  type BorderSpec,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { Box, Row, Text } from '../../elements.js';
import { KgxSpinner } from '../../spinner.js';
import { Button } from '../../kit/button.js';
import { Chip } from '../../display/badge-chip.js';
import { CodeHighlight } from '../../syntax/highlight.js';
import { resolveSyntaxLanguage } from '../../syntax/engine.js';
import type { SyntaxTheme } from '../../syntax/types.js';
import { useSay } from '../../provider/language.js';

function hairlineBorder(side: 'top' | 'bottom' = 'bottom'): BorderSpec {
  const b = { width: 1, style: 'solid' as const, color: colorToken('border') };
  return {
    width: 0,
    style: 'solid',
    color: transparentColor,
    sides: side === 'top' ? { top: b } : { bottom: b },
  };
}

export type ChatLoaderVariant =
  'circular' | 'dots' | 'typing' | 'wave' | 'bars' | 'pulse' | 'pulse-dot' | 'bounce' | 'classic';

export type ChatLoaderSize = 'sm' | 'md' | 'lg';

export interface ChatLoaderProps {
  readonly variant?: ChatLoaderVariant;
  readonly size?: ChatLoaderSize;
  readonly text?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly ariaLabel?: string;
}

const LOADER_PX: Record<ChatLoaderSize, number> = { sm: 14, md: 18, lg: 24 };

export function ChatLoader({
  variant = 'circular',
  size = 'md',
  text,
  className,
  style,
  ariaLabel: ownAriaLabel,
}: ChatLoaderProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Loading');
  const [tick, setTick] = React.useState(0);
  const pxSize = LOADER_PX[size];
  const dotPx = size === 'sm' ? 4 : size === 'lg' ? 7 : 5;

  React.useEffect(() => {
    if (variant === 'circular' || variant === 'classic') return;
    const timer = setInterval(() => setTick((t) => (t + 1) % 6), 240);
    return () => clearInterval(timer);
  }, [variant]);

  if (variant === 'circular' || variant === 'classic') {
    return (
      <Row gapPx={8} align="center" className={className} style={style}>
        <KgxSpinner size={pxSize} label={ariaLabel} />
        {text && (
          <Text size={13} tone="muted">
            {text}
          </Text>
        )}
      </Row>
    );
  }

  if (variant === 'pulse' || variant === 'pulse-dot') {
    const active = tick % 2 === 0;
    return (
      <Row gapPx={8} align="center" className={className} style={style}>
        <Box
          role="status"
          ariaLabel={ariaLabel}
          style={{
            layout: { width: px(pxSize), height: px(pxSize) },
            material: new SolidMaterial(colorToken('accent')),
            opacity: active ? 0.92 : 0.35,
            corners: corners(999, 'round'),
          }}
        />
        {text && (
          <Text size={13} tone="muted">
            {text}
          </Text>
        )}
      </Row>
    );
  }

  const barCount = variant === 'wave' || variant === 'bars' ? 4 : 3;
  return (
    <Row
      gapPx={4}
      align="center"
      role="status"
      ariaLabel={ariaLabel}
      className={className}
      style={style}
    >
      {Array.from({ length: barCount }, (_, idx) => {
        const active = tick % barCount === idx;
        const barH =
          variant === 'bars' || variant === 'wave'
            ? active
              ? pxSize
              : Math.round(pxSize * 0.45)
            : dotPx;
        return (
          <Box
            key={idx}
            style={{
              layout: {
                width: px(variant === 'bars' ? 3 : dotPx),
                height: px(barH),
                ...(variant === 'bounce' && active ? { margin: insets(0, 0, 3, 0) } : {}),
              },
              material: new SolidMaterial(colorToken(active ? 'accent' : 'textMuted')),
              opacity: active ? 1 : 0.4,
              corners: corners(999, 'round'),
            }}
          />
        );
      })}
      {text && (
        <Text size={13} tone="muted">
          {text}
        </Text>
      )}
    </Row>
  );
}

export { ChatLoader as Loader, type ChatLoaderProps as LoaderProps };

export interface TextShimmerProps {
  readonly duration?: number;
  readonly spread?: number;
  readonly repeatDelay?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

export function TextShimmer({
  duration = 1.8,
  spread: _spread,
  repeatDelay = 0,
  className,
  style,
  children,
}: TextShimmerProps): React.ReactElement {
  const [phase, setPhase] = React.useState(0);
  React.useEffect(() => {
    const stepMs = Math.max(80, Math.round(((duration + repeatDelay) * 1000) / 8));
    const id = setInterval(() => setPhase((p) => (p + 1) % 8), stepMs);
    return () => clearInterval(id);
  }, [duration, repeatDelay]);
  const opacity = phase < 4 ? 0.55 + phase * 0.1 : 0.95 - (phase - 4) * 0.1;
  return (
    <Text
      className={className}
      size={13.5}
      weight={500}
      tone="secondary"
      style={composeStyles({ opacity }, style)}
    >
      {children}
    </Text>
  );
}

interface CodeBlockContextValue {
  readonly code: string;
  readonly language?: string;
  readonly fileName?: string;
  readonly showLineNumbers: boolean;
  readonly syntaxTheme?: SyntaxTheme;
  readonly onCopy?: (code: string) => void;
}

const CodeBlockContext = React.createContext<CodeBlockContextValue>({
  code: '',
  showLineNumbers: false,
});

export interface CodeBlockProps {
  readonly code?: string;
  readonly language?: string;
  readonly fileName?: string;
  readonly filename?: string;
  readonly showLineNumbers?: boolean;
  readonly showCopyButton?: boolean;
  readonly syntaxTheme?: SyntaxTheme;
  readonly onCopy?: (code: string) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function CodeBlockRoot({
  code,
  language,
  fileName,
  filename,
  showLineNumbers = false,
  showCopyButton = true,
  syntaxTheme,
  onCopy,
  className,
  style,
  children,
}: CodeBlockProps): React.ReactElement {
  const resolvedCode = code ?? (typeof children === 'string' ? children : '');
  const resolvedFile = fileName ?? filename;
  const resolvedLanguage = language ?? resolveSyntaxLanguage(undefined, resolvedFile);
  const hasCompound = typeof children !== 'string' && children !== undefined;

  return (
    <CodeBlockContext.Provider
      value={{
        code: resolvedCode,
        language: resolvedLanguage,
        fileName: resolvedFile,
        showLineNumbers,
        syntaxTheme,
        onCopy,
      }}
    >
      <Box
        className={className}
        dataKind="code-block"
        style={composeStyles(
          {
            layout: { width: pct(100), display: 'flex', direction: 'column', overflow: 'hidden' },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            corners: corners(12),
            border: { width: 1, style: 'solid', color: colorToken('border') },
          },
          style,
        )}
      >
        {hasCompound ? (
          children
        ) : (
          <>
            {(resolvedFile || resolvedLanguage || showCopyButton) && (
              <CodeBlockHeader>
                <Row gapPx={8} align="center">
                  {resolvedFile && (
                    <Text size={12} weight={600}>
                      {resolvedFile}
                    </Text>
                  )}
                  {resolvedLanguage && (
                    <Chip size="sm" variant="soft">
                      {resolvedLanguage}
                    </Chip>
                  )}
                </Row>
                {showCopyButton && <CodeBlockCopyButton />}
              </CodeBlockHeader>
            )}
            <CodeBlockContent
              code={resolvedCode}
              language={resolvedLanguage}
              fileName={resolvedFile}
              showLineNumbers={showLineNumbers}
              syntaxTheme={syntaxTheme}
            />
          </>
        )}
      </Box>
    </CodeBlockContext.Provider>
  );
}

function CodeBlockHeader({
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
      justify="between"
      align="center"
      className={className}
      style={composeStyles(
        {
          layout: { padding: insets(8, 12), width: pct(100) },
          material: new SolidMaterial(rgba(128, 128, 140, 0.06)),
          border: hairlineBorder('bottom'),
        },
        style,
      )}
    >
      {children}
    </Row>
  );
}

function CodeBlockCopyButton({
  code: propCode,
  onCopy: propOnCopy,
  className,
}: {
  readonly code?: string;
  readonly onCopy?: (code: string) => void;
  readonly className?: string;
}): React.ReactElement {
  const t = useSay();
  const ctx = React.useContext(CodeBlockContext);
  const [copied, setCopied] = React.useState(false);
  const textToCopy = propCode ?? ctx.code;

  const handleCopy = React.useCallback(() => {
    const clip = (
      globalThis as { navigator?: { clipboard?: { writeText?: (s: string) => Promise<void> } } }
    ).navigator?.clipboard;
    if (clip?.writeText) void clip.writeText(textToCopy);
    propOnCopy?.(textToCopy);
    ctx.onCopy?.(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }, [textToCopy, propOnCopy, ctx]);

  return (
    <Button size="sm" variant="ghost" className={className} onPress={handleCopy}>
      {copied ? t('Copied') : t('Copy')}
    </Button>
  );
}

function CodeBlockContent({
  code: propCode,
  language: propLanguage,
  fileName: propFileName,
  showLineNumbers: propLines,
  syntaxTheme: propTheme,
  style,
}: {
  readonly code?: string;
  readonly language?: string;
  readonly fileName?: string;
  readonly showLineNumbers?: boolean;
  readonly syntaxTheme?: SyntaxTheme;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const ctx = React.useContext(CodeBlockContext);
  const raw = propCode ?? ctx.code;
  const lineNums = propLines ?? ctx.showLineNumbers;
  const lang = propLanguage ?? ctx.language;
  const file = propFileName ?? ctx.fileName;
  const theme = propTheme ?? ctx.syntaxTheme;
  return (
    <CodeHighlight
      code={raw}
      language={lang}
      fileName={file}
      showLineNumbers={lineNums}
      syntaxTheme={theme}
      style={style}
    />
  );
}

export const CodeBlock = Object.assign(CodeBlockRoot, {
  Header: CodeBlockHeader,
  Content: CodeBlockContent,
  CopyButton: CodeBlockCopyButton,
});
