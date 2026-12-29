/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Text } from '../../elements.js';
import { Input } from '../../kit/input.js';
import { TextArea } from '../../media.js';
import { CodeHighlight } from '../../syntax/highlight.js';
import { resolveDiagramGraph } from './diagram.js';
import { FlowchartDiagram } from './diagram-view.js';
import { DOC_ACCENT, DOC_CLEAR, docCodeTypography } from './look.js';
import { serializeCodeBlock } from './markdown-patch.js';
import { MicroButton } from './preview-inline.js';
import type { MdCodeBlock } from './types.js';
import { useSay } from '../../provider/language.js';

const canFocus = (value: unknown): value is { focus: () => void } =>
  typeof value === 'object' &&
  value !== null &&
  'focus' in value &&
  typeof value.focus === 'function';

/** Editable fenced code block with theme-backed CodeHighlight, Copy, language tag, and Diagram mode. */
export function EditableCodeBlock({
  block,
  size,
  editing,
  readOnly,
  onActivate,
  onDeactivate,
  onPatch,
  onCopy,
  onDelete,
}: {
  readonly block: MdCodeBlock;
  readonly size: number;
  readonly editing: boolean;
  readonly readOnly: boolean;
  readonly onActivate: () => void;
  readonly onDeactivate: () => void;
  readonly onPatch: (lines: readonly string[], typing: boolean) => void;
  readonly onCopy: (text: string) => void;
  readonly onDelete: () => void;
}): React.ReactElement {
  const t = useSay();
  const [copied, setCopied] = React.useState(false);
  const [showSource, setShowSource] = React.useState(false);
  const textAreaRef = React.useRef<unknown>(null);

  const diagramGraph = React.useMemo(
    () => resolveDiagramGraph(block.code, block.language),
    [block.code, block.language],
  );
  const showDiagram = diagramGraph !== null && !editing && !showSource;

  React.useEffect(() => {
    if (!editing) return;
    const timer = setTimeout(() => {
      if (canFocus(textAreaRef.current)) textAreaRef.current.focus();
    }, 0);
    return () => clearTimeout(timer);
  }, [editing]);

  const handleCopy = (): void => {
    onCopy(block.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const rows = Math.max(2, block.code.split('\n').length);

  return (
    <Box
      dataKind="editor-markdown-code"
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          width: pct(100),
          margin: insets(6, 0),
          overflow: 'hidden',
        },
        corners: corners(8, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('surfaceSecondary', 0.72)),
        border: {
          width: editing ? 1.5 : 1,
          style: 'solid',
          color: editing ? DOC_ACCENT : colorToken('borderSubtle'),
        },
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            gap: px(8),
            padding: insets(4, 10),
            width: pct(100),
          },
          material: new SolidMaterial(colorToken('textPrimary', 0.03)),
          border: {
            width: 0,
            style: 'solid',
            color: DOC_CLEAR,
            sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
          },
        }}
      >
        <Box
          style={{
            layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(6) },
          }}
        >
          {editing && !readOnly ? (
            <Input
              aria-label={t('Code block language')}
              placeholder="language"
              value={block.language ?? ''}
              onChange={(lang) => onPatch(serializeCodeBlock(block.code, lang, block.fence), true)}
              style={{ layout: { width: px(110), height: px(22) } }}
            />
          ) : (
            <Text mono size={11} weight={600} tone="secondary">
              {block.language || (diagramGraph ? 'diagram' : 'plain')}
            </Text>
          )}
        </Box>

        <Box
          style={{
            layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(4) },
          }}
        >
          {diagramGraph && !editing && (
            <MicroButton
              label={showSource ? t('Diagram') : t('Code')}
              icon={showSource ? 'eye' : 'terminal'}
              onClick={() => setShowSource((v) => !v)}
            />
          )}
          <MicroButton
            label={copied ? t('Copied') : t('Copy')}
            icon={copied ? 'check' : 'copy'}
            active={copied}
            onClick={handleCopy}
          />
          {!readOnly && (
            <MicroButton
              label={editing ? t('Done') : t('Edit')}
              icon={editing ? 'check' : 'pencil'}
              active={editing}
              onClick={() => (editing ? onDeactivate() : onActivate())}
            />
          )}
          {editing && !readOnly && (
            <MicroButton label={t('Delete code block')} icon="trash" onClick={onDelete} />
          )}
        </Box>
      </Box>

      {editing && !readOnly ? (
        <Box style={{ layout: { padding: insets(8, 12), width: pct(100) } }}>
          <TextArea
            textAreaRef={textAreaRef}
            ariaLabel={t('Edit code block')}
            value={block.code}
            rows={rows}
            onChange={(next) =>
              onPatch(serializeCodeBlock(next, block.language, block.fence), true)
            }
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                onDeactivate();
              }
            }}
            style={{
              layout: { width: pct(100), padding: insets(0) },
              material: new SolidMaterial(DOC_CLEAR),
              border: { width: 0, style: 'none', color: DOC_CLEAR },
              typography: {
                ...docCodeTypography(Math.max(11, size - 1), 1.5),
                color: colorToken('textPrimary'),
              },
            }}
          />
        </Box>
      ) : showDiagram ? (
        <Box
          onPointerDownEvent={!readOnly ? () => onActivate() : undefined}
          style={{ cursor: readOnly ? 'default' : 'pointer' }}
        >
          <FlowchartDiagram graph={diagramGraph} />
        </Box>
      ) : (
        <Box
          onPointerDownEvent={!readOnly ? () => onActivate() : undefined}
          style={{ layout: { width: pct(100) }, cursor: readOnly ? 'default' : 'text' }}
        >
          <CodeHighlight
            code={block.code}
            {...(block.language ? { language: block.language } : {})}
            fontSize={Math.max(11, size - 1)}
          />
        </Box>
      )}
    </Box>
  );
}
