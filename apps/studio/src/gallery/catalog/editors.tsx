/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useState } from 'react';
import {
  CodeEditor,
  FlowchartDiagram,
  MarkdownEditor,
  MarkdownPreview,
  Stack,
  resolveDiagramGraph,
} from '@kgx/ui';
import type { Category } from '../types.js';

const DEMO_MARKDOWN = `# KazumiGX Unified Editor :sparkles:

Shared **Notes-styled** Markdown & Rich engine running on both DOM and WASM.

> [!TIP]
> Click any paragraph, table cell, checkbox, or code block in the preview to edit it directly!

- [x] Bidirectional WASM + DOM scroll sync
- [x] Theme-backed syntax & highlight tokens
- [ ] Sync with iCloud, Obsidian, and ResoMD

| Component | Target | Editable |
| --- | :---: | :---: |
| \`MarkdownEditor\` | DOM + WASM | Yes |
| \`CodeEditor\` | DOM + WASM | Yes |
| \`FlowchartDiagram\` | VectorGraphic | Source |

\`\`\`mermaid
flowchart LR
  A["Markdown Source"] --> B["ScrollSync"] --> C["Editable Preview"]
\`\`\`
`;

const DEMO_CODE = `import { MarkdownEditor } from '@kgx/ui';

export function NotesCanvas(props: { value: string; onChange: (v: string) => void }) {
  return <MarkdownEditor value={props.value} onChange={props.onChange} defaultMode="split" />;
}`;

function MarkdownEditorSpecimen() {
  const [source, setSource] = useState(DEMO_MARKDOWN);
  return <MarkdownEditor value={source} onChange={setSource} height={420} defaultMode="split" />;
}

function MarkdownPreviewSpecimen() {
  const [source, setSource] = useState(
    `## Live Notes Preview\n\n> Clean typography, circular checkboxes, and ==theme highlights==.\n\n- [ ] Click me to toggle\n- [x] Works identically in Notes & Editor`,
  );
  return <MarkdownPreview source={source} onChange={(next) => setSource(next)} />;
}

function CodeEditorSpecimen() {
  const [code, setCode] = useState(DEMO_CODE);
  return (
    <CodeEditor
      value={code}
      onChange={setCode}
      language="tsx"
      fileName="notes-canvas.tsx"
      height={240}
    />
  );
}

function FlowchartSpecimen() {
  const graph = resolveDiagramGraph(
    `flowchart LR\n  A["iCloud / Immich"] --> B{"Deduplicate"}\n  B --> C["Photos Library"]\n  B --> D["Local Cache"]`,
    'mermaid',
  );
  return <Stack gapPx={8}>{graph ? <FlowchartDiagram graph={graph} /> : null}</Stack>;
}

export const editorsCategory: Category = {
  id: 'editors',
  title: 'Editors & Markdown',
  specimens: [
    {
      name: 'MarkdownEditor',
      description:
        'Reusable split Markdown editor with Notes-grade live editable preview and WASM + DOM block-level scroll sync.',
      wide: true,
      render: () => <MarkdownEditorSpecimen />,
    },
    {
      name: 'MarkdownPreview',
      description: 'Standalone Notes-styled editable Markdown preview with checklists and tables.',
      wide: true,
      render: () => <MarkdownPreviewSpecimen />,
    },
    {
      name: 'CodeEditor',
      description: 'Theme-backed syntax-highlighted code editor with line numbers and copy.',
      wide: true,
      render: () => <CodeEditorSpecimen />,
    },
    {
      name: 'FlowchartDiagram',
      description: 'Native VectorGraphic Mermaid and ASCII box diagram renderer.',
      wide: true,
      render: () => <FlowchartSpecimen />,
    },
  ],
};
