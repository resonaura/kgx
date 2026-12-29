/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px, type ColorValue } from '@kgx/ir';
import {
  resolveColorToCss,
  type HostVectorPath,
  type HostVectorRect,
  type HostVectorText,
} from '@kgx/host';
import { useKgxUi } from '../../context.js';
import { Box } from '../../elements.js';
import { VectorGraphic } from '../../media.js';
import {
  layoutFlowchart,
  parseFlowchart,
  resolveDiagramGraph,
  type DiagramGraph,
} from './diagram.js';
import { useSay } from '../../provider/language.js';

const NODE_TOKENS: readonly ColorValue[] = [
  colorToken('accent'),
  colorToken('hueGreen'),
  colorToken('hueOrange'),
  colorToken('hueViolet'),
  colorToken('hueTeal'),
  colorToken('hueRed'),
];

export interface FlowchartDiagramProps {
  /** Pre-parsed graph or raw Mermaid / ASCII flowchart source string. */
  readonly graph?: DiagramGraph;
  readonly source?: string;
  readonly language?: string;
}

/** Theme-backed vector flowchart renderer for Mermaid and ASCII diagrams across DOM & WASM. */
export function FlowchartDiagram({
  graph: given,
  source,
  language,
}: FlowchartDiagramProps): React.ReactElement | null {
  const t = useSay();
  const { theme } = useKgxUi();
  const graph = React.useMemo(
    () =>
      given ?? (source ? (resolveDiagramGraph(source, language) ?? parseFlowchart(source)) : null),
    [given, source, language],
  );
  const layout = React.useMemo(() => (graph ? layoutFlowchart(graph) : null), [graph]);

  const palette = React.useMemo(() => {
    const css = (value: ColorValue): string => resolveColorToCss(value, theme, false);
    return {
      nodes: NODE_TOKENS.map(css),
      nodeText: css(colorToken('accentForeground')),
      line: css(colorToken('textMuted')),
      labelBg: css(colorToken('surface')),
      labelBorder: css(colorToken('borderSubtle')),
      labelText: css(colorToken('textSecondary')),
    };
  }, [theme]);

  const shapes = React.useMemo(() => {
    if (!layout) return null;
    const rects: HostVectorRect[] = [];
    const paths: HostVectorPath[] = [];
    const texts: HostVectorText[] = [];

    for (const edge of layout.edges) {
      paths.push({
        d: edge.path,
        fill: 'none',
        stroke: palette.line,
        strokeWidth: 1.75,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        ...(edge.dashed ? { strokeDasharray: '5 4' } : {}),
      });
      for (const arrow of edge.arrowPaths) {
        paths.push({ d: arrow, fill: palette.line, stroke: 'none' });
      }
    }

    for (const node of layout.nodes) {
      const fill = palette.nodes[node.colorIndex % palette.nodes.length] ?? palette.nodes[0]!;
      const rx = node.shape === 'round' ? node.height / 2 : node.shape === 'diamond' ? 4 : 10;
      rects.push({
        x: node.x,
        y: node.y,
        width: node.width,
        height: node.height,
        rx,
        ry: rx,
        fill,
      });
      const shown = node.label.length > 26 ? `${node.label.slice(0, 25)}…` : node.label;
      texts.push({
        x: node.x + node.width / 2,
        y: node.y + node.height / 2 + 4,
        content: shown,
        size: 12,
        weight: 600,
        fill: palette.nodeText,
        anchor: 'middle',
      });
    }

    for (const edge of layout.edges) {
      if (!edge.label || edge.labelX === undefined || edge.labelY === undefined) continue;
      const w = Math.max(36, edge.label.length * 6.8 + 14);
      const h = 20;
      rects.push({
        x: edge.labelX - w / 2,
        y: edge.labelY - h / 2,
        width: w,
        height: h,
        rx: 6,
        ry: 6,
        fill: palette.labelBg,
        stroke: palette.labelBorder,
        strokeWidth: 1,
      });
      texts.push({
        x: edge.labelX,
        y: edge.labelY + 3.5,
        content: edge.label,
        size: 10.5,
        weight: 500,
        fill: palette.labelText,
        anchor: 'middle',
      });
    }

    return { rects, paths, texts };
  }, [layout, palette]);

  if (!layout || !shapes) return null;

  return (
    <Box
      dataKind="editor-markdown-diagram"
      motion={{
        initial: { opacity: 0, scale: 0.98 },
        animate: { opacity: 1, scale: 1 },
        durationMs: 180,
        ease: [0.22, 1, 0.36, 1],
      }}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: pct(100),
          padding: insets(12, 10),
        },
      }}
    >
      <VectorGraphic
        preserveColors
        role="img"
        ariaLabel={t('Flowchart diagram with {count} nodes', { count: layout.nodes.length })}
        viewWidth={layout.width}
        viewHeight={layout.height}
        width="100%"
        rects={shapes.rects}
        paths={shapes.paths}
        texts={shapes.texts}
        style={{ layout: { maxWidth: px(layout.width), height: px(layout.height) } }}
      />
    </Box>
  );
}
