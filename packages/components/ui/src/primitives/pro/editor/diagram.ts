/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { asciiToMermaid, isAsciiDiagram } from './ascii-diagram.js';

export { asciiToMermaid, isAsciiDiagram };

export interface DiagramNode {
  readonly id: string;
  readonly label: string;
  readonly shape: 'rect' | 'round' | 'diamond';
  readonly colorIndex: number;
}

export interface DiagramEdge {
  readonly from: string;
  readonly to: string;
  readonly label?: string;
  readonly dashed?: boolean;
  readonly bidirectional?: boolean;
}

export interface DiagramGraph {
  readonly direction: 'TD' | 'LR';
  readonly nodes: readonly DiagramNode[];
  readonly edges: readonly DiagramEdge[];
}

export interface PositionedNode extends DiagramNode {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PositionedEdge extends DiagramEdge {
  readonly path: string;
  readonly arrowPaths: readonly string[];
  readonly labelX?: number;
  readonly labelY?: number;
}

export interface FlowchartLayout {
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly PositionedNode[];
  readonly edges: readonly PositionedEdge[];
}

const NODE_TOKEN =
  /^([A-Za-z_][\w-]*)(?:\(\[([^\]]+)\]\)|\[(?:"([^"]+)"|([^\]]+))\]|\((?:"([^"]+)"|([^)]+))\)|\{(?:"([^"]+)"|([^}]+))\})?(?::::c(\d+))?$/;

const EDGE_PATTERN =
  /^(.+?)\s*(<-->|-->|-\.->|==>|--\s*([^->]+?)\s*-->)\s*(?:\|(?:"([^"]+)"|([^|]+))\|\s*)?(.+?)$/;

function parseNodeToken(
  raw: string,
  map: Map<string, DiagramNode>,
  counter: { value: number },
): string | null {
  const cleaned = raw.trim().replace(/;$/, '');
  const match = NODE_TOKEN.exec(cleaned);
  if (!match?.[1]) return null;
  const id = match[1];
  const label = match[2] ?? match[3] ?? match[4] ?? match[5] ?? match[6] ?? match[7] ?? match[8];
  const shape: DiagramNode['shape'] =
    match[7] || match[8] ? 'diamond' : match[2] || match[5] || match[6] ? 'round' : 'rect';
  const colorHint = match[9] !== undefined ? Number.parseInt(match[9], 10) : undefined;
  const existing = map.get(id);
  if (!existing) {
    const colorIndex = colorHint ?? counter.value % 6;
    counter.value += 1;
    map.set(id, { id, label: label ?? id, shape, colorIndex });
  } else if (label && existing.label === existing.id) {
    map.set(id, {
      ...existing,
      label,
      shape,
      ...(colorHint !== undefined ? { colorIndex: colorHint } : {}),
    });
  }
  return id;
}

/** Parses Mermaid `flowchart` / `graph` syntax into a typed graph. */
export function parseFlowchart(source: string): DiagramGraph | null {
  const lines = source
    .replaceAll('\r\n', '\n')
    .split('\n')
    .map((line) => line.replace(/%%.*$/, '').trim())
    .filter((line) => line !== '');
  if (lines.length === 0) return null;

  const header = /^(?:flowchart|graph)\s+(TD|TB|LR|RL|BT)\b/i.exec(lines[0] ?? '');
  if (!header?.[1]) return null;
  const rawDir = header[1].toUpperCase();
  const direction: 'TD' | 'LR' = rawDir === 'LR' || rawDir === 'RL' ? 'LR' : 'TD';

  const nodes = new Map<string, DiagramNode>();
  const edges: DiagramEdge[] = [];
  const counter = { value: 0 };

  for (const line of lines.slice(1)) {
    if (/^(?:classDef|style|linkStyle|subgraph|end)\b/i.test(line)) continue;
    const chainParts = line.split(/\s+(?=<-->|-->|-\.->|==>)/);
    if (chainParts.length > 1) {
      let currentSrc = chainParts[0] ?? '';
      for (let i = 1; i < chainParts.length; i += 1) {
        const segment = `${currentSrc} ${chainParts[i] ?? ''}`;
        const edgeMatch = EDGE_PATTERN.exec(segment);
        if (edgeMatch?.[1] && edgeMatch[2] && edgeMatch[6]) {
          const from = parseNodeToken(edgeMatch[1], nodes, counter);
          const to = parseNodeToken(edgeMatch[6], nodes, counter);
          if (from && to) {
            const op = edgeMatch[2];
            const label = (edgeMatch[3] ?? edgeMatch[4] ?? edgeMatch[5])?.trim();
            edges.push({
              from,
              to,
              ...(label ? { label } : {}),
              ...(op.includes('-.->') ? { dashed: true } : {}),
              ...(op === '<-->' ? { bidirectional: true } : {}),
            });
          }
          currentSrc = edgeMatch[6];
        }
      }
      continue;
    }

    const edgeMatch = EDGE_PATTERN.exec(line);
    if (edgeMatch?.[1] && edgeMatch[2] && edgeMatch[6]) {
      const from = parseNodeToken(edgeMatch[1], nodes, counter);
      const to = parseNodeToken(edgeMatch[6], nodes, counter);
      if (from && to) {
        const op = edgeMatch[2];
        const label = (edgeMatch[3] ?? edgeMatch[4] ?? edgeMatch[5])?.trim();
        edges.push({
          from,
          to,
          ...(label ? { label } : {}),
          ...(op.includes('-.->') ? { dashed: true } : {}),
          ...(op === '<-->' ? { bidirectional: true } : {}),
        });
      }
      continue;
    }
    parseNodeToken(line, nodes, counter);
  }

  if (nodes.size === 0) return null;
  return { direction, nodes: [...nodes.values()], edges };
}

/** Resolves either explicit Mermaid flowchart or auto-detected ASCII diagram into a graph. */
export function resolveDiagramGraph(code: string, language?: string): DiagramGraph | null {
  if (language === 'mermaid') return parseFlowchart(code);
  if (!language && isAsciiDiagram(code)) {
    const converted = asciiToMermaid(code);
    return converted ? parseFlowchart(converted) : null;
  }
  return null;
}

function arrowHeadPath(tipX: number, tipY: number, fromX: number, fromY: number): string {
  const angle = Math.atan2(tipY - fromY, tipX - fromX);
  const len = 8;
  const spread = Math.PI / 6;
  const x1 = tipX - len * Math.cos(angle - spread);
  const y1 = tipY - len * Math.sin(angle - spread);
  const x2 = tipX - len * Math.cos(angle + spread);
  const y2 = tipY - len * Math.sin(angle + spread);
  return `M ${tipX.toFixed(1)} ${tipY.toFixed(1)} L ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
}

/** Deterministic layered DAG layout computing node rects and smooth Bezier connector paths. */
export function layoutFlowchart(graph: DiagramGraph): FlowchartLayout {
  const rank = new Map<string, number>();
  const inDeg = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const node of graph.nodes) {
    rank.set(node.id, 0);
    inDeg.set(node.id, 0);
    adj.set(node.id, []);
  }
  for (const edge of graph.edges) {
    adj.get(edge.from)?.push(edge.to);
    inDeg.set(edge.to, (inDeg.get(edge.to) ?? 0) + 1);
  }
  const queue = graph.nodes.filter((n) => (inDeg.get(n.id) ?? 0) === 0).map((n) => n.id);
  const visited = new Set<string>();
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const curRank = rank.get(cur) ?? 0;
    for (const next of adj.get(cur) ?? []) {
      rank.set(next, Math.max(rank.get(next) ?? 0, curRank + 1));
      if (!visited.has(next)) queue.push(next);
    }
  }

  const layers = new Map<number, DiagramNode[]>();
  for (const node of graph.nodes) {
    const r = rank.get(node.id) ?? 0;
    const list = layers.get(r) ?? [];
    list.push(node);
    layers.set(r, list);
  }

  const pad = 24;
  const nodeH = 38;
  const gapMain = graph.direction === 'LR' ? 62 : 52;
  const gapCross = 22;
  const measureWidth = (label: string): number =>
    Math.max(88, Math.min(220, label.length * 7.6 + 28));

  const sortedRanks = [...layers.keys()].sort((a, b) => a - b);
  const positioned = new Map<string, PositionedNode>();

  if (graph.direction === 'LR') {
    const colWidths = sortedRanks.map((r) =>
      Math.max(...(layers.get(r) ?? []).map((n) => measureWidth(n.label))),
    );
    const maxColH = Math.max(
      ...sortedRanks.map((r) => {
        const count = (layers.get(r) ?? []).length;
        return count * nodeH + Math.max(0, count - 1) * gapCross;
      }),
    );
    let x = pad;
    sortedRanks.forEach((r, colIdx) => {
      const colNodes = layers.get(r) ?? [];
      const colW = colWidths[colIdx] ?? 100;
      const colH = colNodes.length * nodeH + Math.max(0, colNodes.length - 1) * gapCross;
      let y = pad + (maxColH - colH) / 2;
      for (const node of colNodes) {
        const width = measureWidth(node.label);
        positioned.set(node.id, { ...node, x: x + (colW - width) / 2, y, width, height: nodeH });
        y += nodeH + gapCross;
      }
      x += colW + gapMain;
    });
    return finishEdges(graph, positioned, x - gapMain + pad, maxColH + pad * 2);
  }

  const rowWidths = sortedRanks.map((r) => {
    const list = layers.get(r) ?? [];
    return (
      list.reduce((sum, node) => sum + measureWidth(node.label), 0) +
      Math.max(0, list.length - 1) * gapCross
    );
  });
  const maxRowW = Math.max(200, ...rowWidths);
  let y = pad;
  sortedRanks.forEach((r, rowIdx) => {
    const rowNodes = layers.get(r) ?? [];
    const rowW = rowWidths[rowIdx] ?? 100;
    let x = pad + (maxRowW - rowW) / 2;
    for (const node of rowNodes) {
      const width = measureWidth(node.label);
      positioned.set(node.id, { ...node, x, y, width, height: nodeH });
      x += width + gapCross;
    }
    y += nodeH + gapMain;
  });
  return finishEdges(graph, positioned, maxRowW + pad * 2, y - gapMain + pad);
}

function finishEdges(
  graph: DiagramGraph,
  positioned: Map<string, PositionedNode>,
  width: number,
  height: number,
): FlowchartLayout {
  const edges: PositionedEdge[] = [];
  for (const edge of graph.edges) {
    const a = positioned.get(edge.from);
    const b = positioned.get(edge.to);
    if (!a || !b) continue;
    let x1: number;
    let y1: number;
    let x2: number;
    let y2: number;
    let cx1: number;
    let cy1: number;
    let cx2: number;
    let cy2: number;
    if (graph.direction === 'LR') {
      const forward = b.x >= a.x;
      x1 = forward ? a.x + a.width : a.x;
      y1 = a.y + a.height / 2;
      x2 = forward ? b.x : b.x + b.width;
      y2 = b.y + b.height / 2;
      const midX = (x1 + x2) / 2;
      cx1 = midX;
      cy1 = y1;
      cx2 = midX;
      cy2 = y2;
    } else {
      const downward = b.y >= a.y;
      x1 = a.x + a.width / 2;
      y1 = downward ? a.y + a.height : a.y;
      x2 = b.x + b.width / 2;
      y2 = downward ? b.y : b.y + b.height;
      const midY = (y1 + y2) / 2;
      cx1 = x1;
      cy1 = midY;
      cx2 = x2;
      cy2 = midY;
    }
    const path = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${cx1.toFixed(1)} ${cy1.toFixed(1)} ${cx2.toFixed(1)} ${cy2.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    const arrows = [arrowHeadPath(x2, y2, cx2, cy2)];
    if (edge.bidirectional) arrows.push(arrowHeadPath(x1, y1, cx1, cy1));
    edges.push({
      ...edge,
      path,
      arrowPaths: arrows,
      ...(edge.label ? { labelX: (x1 + x2) / 2, labelY: (y1 + y2) / 2 } : {}),
    });
  }
  return {
    width: Math.max(240, Math.round(width)),
    height: Math.max(100, Math.round(height)),
    nodes: [...positioned.values()],
    edges,
  };
}
