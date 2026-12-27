/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Detects and converts ASCII box-and-arrow flow diagrams into Mermaid flowchart syntax
 * (ported from ResoMD).
 */

const BOX_DRAWING_RE = /[│┌┐└┘├┤┬┴┼─═║▼▲►◄]/;
const ARROW_CHARS_RE = /[►◄▼▲→←]/;
const NODE_RE_TEST = /\[[^\]]{1,80}\]/;

/** Returns true if a code block looks like an ASCII box-and-arrow flow diagram. */
export function isAsciiDiagram(code: string): boolean {
  if (!BOX_DRAWING_RE.test(code)) return false;
  if (!NODE_RE_TEST.test(code)) return false;
  if (!ARROW_CHARS_RE.test(code)) return false;
  const lines = code.split('\n').filter((line) => line.trim() !== '');
  if (lines.length < 2) return false;
  return lines.filter((line) => BOX_DRAWING_RE.test(line)).length >= 2;
}

interface AsciiNode {
  readonly id: string;
  readonly label: string;
  readonly lineIdx: number;
  readonly colCenter: number;
}

interface AsciiEdge {
  readonly from: string;
  readonly to: string;
  readonly label?: string;
  readonly bidirectional?: boolean;
}

interface BranchLine {
  readonly lineIdx: number;
  readonly rootCol: number;
  readonly branchCols: readonly number[];
}

function makeNodeId(label: string, idx: number): string {
  const safe = label
    .replace(/[^a-zA-Z0-9]/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  return `N${idx}_${safe || 'node'}`;
}

function extractParenLabel(segment: string): string | undefined {
  const match = /\(([^)]{1,60})\)/.exec(segment);
  return match?.[1]?.trim() || undefined;
}

function parseAsciiNodes(lines: readonly string[]): readonly AsciiNode[] {
  const nodes: AsciiNode[] = [];
  const seen = new Set<string>();
  lines.forEach((line, lineIdx) => {
    const re = /\[([^\]]{1,80})\]/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(line)) !== null) {
      const label = match[1] ?? '';
      if (!label || seen.has(label)) continue;
      seen.add(label);
      const start = match.index;
      const end = start + match[0].length;
      nodes.push({
        id: makeNodeId(label, nodes.length),
        label,
        lineIdx,
        colCenter: (start + end) / 2,
      });
    }
  });
  return nodes;
}

function parseAsciiHorizontalEdges(
  lines: readonly string[],
  nodes: readonly AsciiNode[],
): readonly AsciiEdge[] {
  const edges: AsciiEdge[] = [];
  const byLabel = new Map(nodes.map((node) => [node.label, node]));
  for (const line of lines) {
    const re = /\[([^\]]{1,80})\]/g;
    const found: { readonly label: string; readonly start: number; readonly end: number }[] = [];
    let match: RegExpExecArray | null;
    while ((match = re.exec(line)) !== null) {
      found.push({ label: match[1] ?? '', start: match.index, end: match.index + match[0].length });
    }
    for (let i = 0; i < found.length - 1; i += 1) {
      const a = found[i]!;
      const b = found[i + 1]!;
      const nodeA = byLabel.get(a.label);
      const nodeB = byLabel.get(b.label);
      if (!nodeA || !nodeB) continue;
      const seg = line.slice(a.end, b.start);
      const label = extractParenLabel(seg);
      const hasRight = /[►>→]/.test(seg);
      const hasLeft = /[◄<←]/.test(seg);
      if (hasRight && !hasLeft) {
        edges.push({ from: nodeA.id, to: nodeB.id, ...(label ? { label } : {}) });
      } else if (hasLeft && !hasRight) {
        edges.push({ from: nodeB.id, to: nodeA.id, ...(label ? { label } : {}) });
      } else if (hasLeft && hasRight) {
        edges.push({
          from: nodeA.id,
          to: nodeB.id,
          bidirectional: true,
          ...(label ? { label } : {}),
        });
      }
    }
  }
  return edges;
}

function parseAsciiBranchLines(lines: readonly string[]): readonly BranchLine[] {
  const branches: BranchLine[] = [];
  lines.forEach((line, lineIdx) => {
    if (!line.includes('┌')) return;
    const rootCol = line.includes('┼') ? line.indexOf('┼') : line.indexOf('┬');
    if (rootCol === -1) return;
    const leftEnd = line.lastIndexOf('┌', rootCol);
    const rightEnd = line.indexOf('┐', rootCol);
    if (leftEnd === -1 || rightEnd === -1) return;
    branches.push({ lineIdx, rootCol, branchCols: [leftEnd, rootCol, rightEnd] });
  });
  return branches;
}

function parseAsciiVerticalEdges(
  lines: readonly string[],
  nodes: readonly AsciiNode[],
  branches: readonly BranchLine[],
): readonly AsciiEdge[] {
  const edges: AsciiEdge[] = [];
  const added = new Set<string>();
  const tol = 14;
  const add = (from: string, to: string, label?: string): void => {
    const key = `${from}->${to}`;
    if (added.has(key)) return;
    added.add(key);
    edges.push({ from, to, ...(label ? { label } : {}) });
  };
  const closestAbove = (col: number, beforeLine: number): AsciiNode | undefined =>
    nodes
      .filter((n) => Math.abs(n.colCenter - col) <= tol && n.lineIdx < beforeLine)
      .toSorted(
        (a, b) =>
          b.lineIdx - a.lineIdx || Math.abs(a.colCenter - col) - Math.abs(b.colCenter - col),
      )[0];
  const closestBelow = (col: number, afterLine: number): AsciiNode | undefined =>
    nodes
      .filter((n) => Math.abs(n.colCenter - col) <= tol && n.lineIdx > afterLine)
      .toSorted(
        (a, b) =>
          a.lineIdx - b.lineIdx || Math.abs(a.colCenter - col) - Math.abs(b.colCenter - col),
      )[0];

  const branchArrows = new Set<string>();
  for (const branch of branches) {
    const root = closestAbove(branch.rootCol, branch.lineIdx);
    if (!root) continue;
    for (const col of branch.branchCols) {
      let matched = false;
      for (let l = branch.lineIdx + 1; l < lines.length && l <= branch.lineIdx + 5; l += 1) {
        const line = lines[l] ?? '';
        let from = 0;
        let idx: number;
        while ((idx = line.indexOf('▼', from)) !== -1) {
          if (Math.abs(idx - col) <= tol) {
            branchArrows.add(`${l},${idx}`);
            const label = extractParenLabel(line.slice(idx, idx + 40));
            const below = closestBelow(col, branch.lineIdx);
            if (below && below.id !== root.id) add(root.id, below.id, label);
            matched = true;
            break;
          }
          from = idx + 1;
        }
        if (matched) break;
      }
    }
  }

  lines.forEach((line, lineIdx) => {
    let from = 0;
    let col: number;
    while ((col = line.indexOf('▼', from)) !== -1) {
      from = col + 1;
      if (branchArrows.has(`${lineIdx},${col}`)) continue;
      const above = closestAbove(col, lineIdx);
      const below = closestBelow(col, lineIdx);
      if (!above || !below) continue;
      let label: string | undefined;
      for (let l = above.lineIdx + 1; l < below.lineIdx && !label; l += 1) {
        label = extractParenLabel(lines[l] ?? '');
      }
      add(above.id, below.id, label);
    }
  });
  return edges;
}

/** Converts an ASCII box-and-arrow diagram into Mermaid flowchart syntax. */
export function asciiToMermaid(code: string): string {
  const lines = code.split('\n');
  const nodes = parseAsciiNodes(lines);
  if (nodes.length < 2) return '';
  const hEdges = parseAsciiHorizontalEdges(lines, nodes);
  const branches = parseAsciiBranchLines(lines);
  const vEdges = parseAsciiVerticalEdges(lines, nodes, branches);
  const allEdges = [...hEdges, ...vEdges];
  if (allEdges.length === 0) return '';

  const outDeg = new Map<string, number>();
  const inDeg = new Map<string, number>();
  for (const edge of allEdges) {
    outDeg.set(edge.from, (outDeg.get(edge.from) ?? 0) + 1);
    inDeg.set(edge.to, (inDeg.get(edge.to) ?? 0) + 1);
  }
  const linear =
    [...outDeg.values()].every((d) => d <= 1) &&
    [...inDeg.values()].every((d) => d <= 1) &&
    branches.length === 0;

  const direction: 'TD' | 'LR' =
    hEdges.length > 0 && hEdges.length >= vEdges.length
      ? 'LR'
      : linear && nodes.length <= 4
        ? 'LR'
        : 'TD';

  const out: string[] = [`flowchart ${direction}`];
  nodes.forEach((node, idx) => {
    out.push(`  ${node.id}["${node.label.replaceAll('"', "'")}"]:::c${idx % 6}`);
  });
  for (const edge of allEdges) {
    const arrow = edge.bidirectional ? '<-->' : '-->';
    out.push(
      edge.label
        ? `  ${edge.from} ${arrow}|"${edge.label.replaceAll('"', "'")}"| ${edge.to}`
        : `  ${edge.from} ${arrow} ${edge.to}`,
    );
  }
  return out.join('\n');
}
