/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Pressable, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { ScrollView, TextArea } from '../../media.js';
import { CodeHighlight } from '../../syntax/highlight.js';
import { DOC_CLEAR, docCodeTypography } from './look.js';
import { useSay } from '../../provider/language.js';

/** Height of the bar with the name of the file. */
const HEADER = 34;

export interface CodeEditorProps {
  readonly value: string;
  readonly onChange?: (value: string) => void;
  readonly language?: string;
  readonly fileName?: string;
  readonly readOnly?: boolean;
  readonly lineNumbers?: boolean;
  readonly fontSize?: number;
  readonly height?: number;
  readonly placeholder?: string;
  readonly ariaLabel?: string;
  readonly onCopy?: (text: string) => void;
}

/**
 * Reusable classic code editor combining theme-backed `CodeHighlight`, synced line numbers,
 * smart indent preservation on Tab, and an optional header bar with language & copy controls.
 */
export function CodeEditor({
  value,
  onChange,
  language = 'ts',
  fileName,
  readOnly = false,
  lineNumbers = true,
  fontSize = 13,
  height = 320,
  placeholder: ownPlaceholder,
  ariaLabel: ownAriaLabel,
  onCopy,
}: CodeEditorProps): React.ReactElement {
  const t = useSay();
  const placeholder = ownPlaceholder ?? t('// Write code…');
  const ariaLabel = ownAriaLabel ?? t('Code editor');
  const [editing, setEditing] = React.useState(!readOnly);
  const [copied, setCopied] = React.useState(false);
  const lines = React.useMemo(() => value.split('\n'), [value]);
  const lineH = Math.round(fontSize * 1.5);
  const gutterW = Math.max(36, String(lines.length).length * 9 + 18);

  const copy = React.useCallback(() => {
    onCopy?.(value);
    if (!onCopy && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(value);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  }, [onCopy, value]);

  const handleKeyDown = React.useCallback(
    (e: { readonly key: string; readonly preventDefault: () => void }) => {
      if (readOnly || !onChange) return;
      if (e.key === 'Tab') {
        e.preventDefault();
        onChange(`${value}  `);
      }
    },
    [readOnly, onChange, value],
  );

  return (
    <Box
      dataKind="kgx-code-editor"
      motion={{
        initial: { opacity: 0.92 },
        animate: { opacity: 1 },
        durationMs: 160,
        ease: 'easeOut',
      }}
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          width: pct(100),
          height: px(height),
          overflow: 'hidden',
        },
        corners: corners(10, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('surface')),
        border: { width: 1, color: colorToken('border') },
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            minHeight: px(HEADER),
            gap: px(8),
            padding: insets(0, 12),
            flexShrink: 0,
          },
          material: new SolidMaterial(colorToken('surfaceSecondary', 0.65)),
          border: {
            width: 0,
            style: 'solid',
            color: DOC_CLEAR,
            sides: { bottom: { width: 1, color: colorToken('border', 0.6) } },
          },
        }}
      >
        <Box
          style={{
            layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(8) },
          }}
        >
          <KgxIcon name="terminal" size={13} color={colorToken('textMuted')} />
          <Text size={12} weight={600} tone="primary">
            {fileName ?? (language ? language.toUpperCase() : t('PLAIN TEXT'))}
          </Text>
          {fileName && language && (
            <Box
              style={{
                layout: { padding: insets(1, 6) },
                corners: corners(4, 'superellipse', 1.4),
                material: new SolidMaterial(colorToken('textPrimary', 0.08)),
              }}
            >
              <Text size={10} weight={600} tone="secondary">
                {language}
              </Text>
            </Box>
          )}
        </Box>
        <Box
          style={{
            layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(6) },
          }}
        >
          {!readOnly && onChange && (
            <Pressable
              ariaLabel={editing ? t('Highlight preview') : t('Edit code')}
              onActivate={() => setEditing((v) => !v)}
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  gap: px(4),
                  height: px(22),
                  padding: insets(0, 8),
                },
                corners: corners(5, 'superellipse', 1.4),
                material: new SolidMaterial(colorToken('textPrimary', editing ? 0.1 : 0.05)),
              }}
            >
              <KgxIcon
                name={editing ? 'eye' : 'compose'}
                size={11}
                color={colorToken('textSecondary')}
              />
              <Text size={11} weight={500} tone="secondary">
                {editing ? t('Highlight') : t('Edit')}
              </Text>
            </Pressable>
          )}
          <Pressable
            ariaLabel={t('Copy code')}
            onActivate={copy}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(4),
                height: px(22),
                padding: insets(0, 8),
              },
              corners: corners(5, 'superellipse', 1.4),
              material: new SolidMaterial(colorToken('textPrimary', 0.05)),
            }}
          >
            <KgxIcon
              name={copied ? 'check' : 'copy'}
              size={11}
              color={colorToken('textSecondary')}
            />
            <Text size={11} weight={500} tone="secondary">
              {copied ? t('Copied') : t('Copy')}
            </Text>
          </Pressable>
        </Box>
      </Box>

      <ScrollView
        ariaLabel={ariaLabel}
        style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
      >
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'stretch',
              width: pct(100),
              // Of the list, whose own height a percentage does not find in every renderer.
              minHeight: px(height - HEADER - 2),
              padding: insets(10, 0),
            },
          }}
        >
          {lineNumbers && (
            <Box
              style={{
                layout: {
                  display: 'flex',
                  direction: 'column',
                  alignItems: 'end',
                  width: px(gutterW),
                  flexShrink: 0,
                  padding: insets(0, 10, 0, 8),
                },
                border: {
                  width: 0,
                  style: 'solid',
                  color: DOC_CLEAR,
                  sides: { right: { width: 1, color: colorToken('border', 0.4) } },
                },
              }}
            >
              {lines.map((_, idx) => (
                <Text
                  key={idx}
                  size={fontSize - 1}
                  tone="muted"
                  style={{ typography: { fontFamily: 'mono', lineHeight: lineH / (fontSize - 1) } }}
                >
                  {String(idx + 1)}
                </Text>
              ))}
            </Box>
          )}
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'column',
                flexGrow: 1,
                minWidth: px(0),
                padding: insets(0, 14),
              },
            }}
          >
            {editing && !readOnly && onChange ? (
              <TextArea
                ariaLabel={ariaLabel}
                value={value}
                placeholder={placeholder}
                onChange={onChange}
                onKeyDown={handleKeyDown}
                rows={Math.max(8, lines.length + 1)}
                style={{
                  layout: { width: pct(100), flexGrow: 1, flexShrink: 0 },
                  material: new SolidMaterial(DOC_CLEAR),
                  typography: { ...docCodeTypography(fontSize), lineHeight: 1.5 },
                }}
              />
            ) : (
              <CodeHighlight code={value} language={language} fontSize={fontSize} />
            )}
          </Box>
        </Box>
      </ScrollView>
    </Box>
  );
}
