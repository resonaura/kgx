/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  rgba,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { Box, Row, Stack, Text } from '../../elements.js';
import { KgxCode } from '../../feedback.js';
import { Link } from '../../navigation/breadcrumbs.js';
import { CodeBlock } from './chat-parts.js';

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const tokenRe = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let idx = 0;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('`')) {
      out.push(<KgxCode key={idx++}>{tok.slice(1, -1)}</KgxCode>);
    } else if (tok.startsWith('**')) {
      out.push(
        <Text key={idx++} weight={700}>
          {tok.slice(2, -2)}
        </Text>,
      );
    } else if (tok.startsWith('*')) {
      out.push(
        <Text key={idx++} tone="secondary">
          {tok.slice(1, -1)}
        </Text>,
      );
    } else if (tok.startsWith('[')) {
      const split = tok.indexOf('](');
      const label = tok.slice(1, split);
      const href = tok.slice(split + 2, -1);
      out.push(
        <Link key={idx++} href={href}>
          {label}
        </Link>,
      );
    }
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export interface MarkdownProps {
  readonly children?: string;
  readonly isStreaming?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

export function Markdown({
  children = '',
  isStreaming = false,
  className,
  style,
}: MarkdownProps): React.ReactElement {
  const lines = children.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (line.trimStart().startsWith('```')) {
      const lang = line.trimStart().slice(3).trim() || undefined;
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !(lines[i] ?? '').trimStart().startsWith('```')) {
        codeLines.push(lines[i] ?? '');
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <CodeBlock key={`b-${blocks.length}`} language={lang} code={codeLines.join('\n')} />,
      );
      continue;
    }
    if (/^#{1,4}\s+/.test(line)) {
      const level = line.match(/^(#+)/)?.[1]?.length ?? 1;
      const size = level === 1 ? 20 : level === 2 ? 17 : level === 3 ? 15 : 14;
      blocks.push(
        <Text key={`h-${blocks.length}`} size={size} weight={700}>
          {renderInlineMarkdown(line.replace(/^#+\s+/, ''))}
        </Text>,
      );
      i++;
      continue;
    }
    if (line.startsWith('> ')) {
      blocks.push(
        <Box
          key={`q-${blocks.length}`}
          style={{
            layout: { padding: insets(6, 12) },
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides: { left: { width: 3, color: colorToken('accent') } },
            },
            material: new SolidMaterial(rgba(128, 128, 140, 0.05)),
            corners: corners(4),
          }}
        >
          <Text size={13.5} tone="secondary">
            {renderInlineMarkdown(line.slice(2))}
          </Text>
        </Box>,
      );
      i++;
      continue;
    }
    if (/^\s*[-*]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      const bullet = /^\s*\d+\.\s+/.test(line) ? `${line.match(/^\s*(\d+)\./)?.[1] ?? '•'}.` : '•';
      blocks.push(
        <Row
          key={`l-${blocks.length}`}
          gapPx={8}
          align="start"
          style={{ layout: { padding: insets(0, 0, 0, 8) } }}
        >
          <Text size={13.5} tone="muted">
            {bullet}
          </Text>
          <Text size={13.5}>{renderInlineMarkdown(line.replace(/^\s*(?:[-*]|\d+\.)\s+/, ''))}</Text>
        </Row>,
      );
      i++;
      continue;
    }
    if (line.trim() === '') {
      i++;
      continue;
    }
    blocks.push(
      <Text key={`p-${blocks.length}`} size={13.5}>
        {renderInlineMarkdown(line)}
        {isStreaming && i === lines.length - 1 ? ' ▍' : ''}
      </Text>,
    );
    i++;
  }

  return (
    <Stack gapPx={8} className={className} dataKind="markdown" style={style}>
      {blocks}
    </Stack>
  );
}
