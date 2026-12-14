/* SPDX-License-Identifier: Apache-2.0. */
import { useState } from 'react';
import {
  AgentProgress,
  ApprovalCard,
  ChainOfThought,
  ChatAttachment,
  ChatAttachmentGroup,
  ChatConversation,
  ChatListView,
  ChatLoader,
  ChatMessage,
  ChatMessageActions,
  ChatSources,
  ChatTool,
  CodeBlock,
  Markdown,
  ModelSelector,
  PromptInput,
  PromptSuggestion,
  Reasoning,
  Row,
  Stack,
  TextShimmer,
} from '@kgx/ui';
import type { Category } from '../types.js';

function PromptInputSpecimen() {
  const [messages, setMessages] = useState([
    'Compare Mizu glass cards against Aero translucent surfaces.',
  ]);
  return (
    <Stack gapPx={12}>
      <PromptInput onSubmit={(text) => setMessages((prev) => [...prev, text])}>
        <PromptInput.Header>
          <ModelSelector
            models={[
              { id: 'kgx-pro', name: 'KGX Pro', badge: 'Fast' },
              { id: 'kgx-reason', name: 'KGX Deep', badge: 'Reasoning' },
            ]}
          />
        </PromptInput.Header>
        <PromptInput.Textarea />
        <PromptInput.Footer>
          <ChatAttachmentGroup>
            <ChatAttachment name="mizu-tokens.json" sizeLabel="4 KB" />
          </ChatAttachmentGroup>
          <PromptInput.Submit />
        </PromptInput.Footer>
      </PromptInput>
      {messages.slice(-1).map((m, i) => (
        <ChatMessage key={i} role="user">
          {m}
        </ChatMessage>
      ))}
    </Stack>
  );
}

export const aiCategory: Category = {
  id: 'ai-components',
  title: 'AI & Assistant',
  specimens: [
    {
      name: 'AgentProgress',
      description:
        'Multi-step agent execution tracker showing timing, status icons, and live progress.',
      wide: true,
      render: () => (
        <AgentProgress
          title="Verification Pipeline"
          status="running"
          elapsedMs={1840}
          steps={[
            { id: '1', label: 'Resolve contract slots', status: 'completed', durationMs: 95 },
            {
              id: '2',
              label: 'Compile scene IR graph',
              status: 'running',
              detail: 'Analyzing 8 theme families',
            },
            { id: '3', label: 'Run architecture audit', status: 'pending' },
          ]}
        />
      ),
    },
    {
      name: 'ApprovalCard',
      description:
        'Human-in-the-loop gate presenting risk level, command payload, and approve/deny actions.',
      wide: true,
      render: () => (
        <ApprovalCard
          title="Regenerate component catalogue"
          description="Updates bindings metadata for all workspace packages."
          toolName="catalogue"
          riskLevel="low"
          command="pnpm catalogue"
        />
      ),
    },
    {
      name: 'ChainOfThought',
      description: 'Collapsible reasoning steps with source citation links.',
      wide: true,
      render: () => (
        <ChainOfThought
          defaultOpen
          steps={[
            {
              title: 'Inspect theme contracts',
              description: 'Verified button, card, and input tokens.',
              status: 'complete',
            },
            { title: 'Verify multi-renderer output', status: 'active' },
          ]}
        />
      ),
    },
    {
      name: 'ChatAttachment',
      description: 'Removable file attachment pills and upload trigger row.',
      render: () => (
        <ChatAttachmentGroup>
          <ChatAttachment name="theme-config.ts" sizeLabel="3.4 KB" onRemove={() => undefined} />
          <ChatAttachment name="architecture.md" sizeLabel="12 KB" onRemove={() => undefined} />
        </ChatAttachmentGroup>
      ),
    },
    {
      name: 'ChatConversation',
      description: 'Scrollable thread viewport paired with auto-scroll-to-latest control.',
      wide: true,
      render: () => (
        <ChatConversation>
          <ChatConversation.ScrollArea>
            <ChatMessage role="user">How are tokens structured?</ChatMessage>
            <ChatMessage role="assistant" variant="contained">
              Themes resolve semantic slots without hardcoding hex palettes inside components.
            </ChatMessage>
          </ChatConversation.ScrollArea>
          <ChatConversation.ScrollToBottom />
        </ChatConversation>
      ),
    },
    {
      name: 'ChatListView',
      description: 'Virtual-friendly ordered message feed with built-in empty state.',
      wide: true,
      render: () => (
        <ChatListView
          messages={[
            { id: '1', role: 'user', content: 'Run architecture check' },
            {
              id: '2',
              role: 'assistant',
              content: 'Passed **37 workspace packages** with 0 errors.',
            },
          ]}
        />
      ),
    },
    {
      name: 'ChatLoader',
      description:
        'Animated AI typing and thinking indicators across wave, bars, dots, and pulse modes.',
      render: () => (
        <Row gapPx={20} wrap>
          <ChatLoader variant="wave" text="Streaming" />
          <ChatLoader variant="dots" text="Thinking" />
          <ChatLoader variant="bars" text="Synthesizing" />
        </Row>
      ),
    },
    {
      name: 'ChatMessage',
      description:
        'User, assistant, and system bubbles with avatar initials, markdown, and contained variants.',
      wide: true,
      render: () => (
        <Stack gapPx={12}>
          <ChatMessage role="user" name="Andrii" timestamp="22:40">
            Verify DOM and WASM theme parity
          </ChatMessage>
          <ChatMessage role="assistant" name="KazumiGX" timestamp="22:40" variant="contained">
            Both renderers consume the exact same `@kgx/ir` tree.
          </ChatMessage>
        </Stack>
      ),
    },
    {
      name: 'ChatMessageActions',
      description:
        'Hover toolbar for copying, regenerating, and voting on assistant responses with Lucide icons.',
      render: () => (
        <ChatMessageActions
          textToCopy="Verified tokens across 8 themes."
          onRegenerate={() => undefined}
          onFeedback={() => undefined}
        />
      ),
    },
    {
      name: 'ChatSources',
      description: 'Expandable citation drawer listing referenced documents and URLs.',
      wide: true,
      render: () => (
        <ChatSources
          defaultOpen
          sources={[
            {
              id: '1',
              title: 'Theme Architecture Guide',
              url: 'docs/architecture/themes.md',
              description: 'Slot resolution & inheritance rules.',
            },
            { id: '2', title: 'Scene IR Contract', url: 'packages/core/ir/src/theme.ts' },
          ]}
        />
      ),
    },
    {
      name: 'ChatTool',
      description:
        'Collapsible tool invocation inspector showing input arguments, status badge, timing, and output.',
      wide: true,
      render: () => (
        <ChatTool
          name="check-architecture"
          status="completed"
          durationMs={142}
          defaultOpen
          input='{ "packages": 37 }'
          output="architecture ok: 37 packages"
        />
      ),
    },
    {
      name: 'CodeBlock',
      description:
        'Framed code display with language chip, optional line numbers, and copy trigger.',
      wide: true,
      render: () => (
        <CodeBlock
          language="ts"
          fileName="preview.tsx"
          showLineNumbers
          code={`import { Button } from '@kgx/ui';\n\nexport const Action = () => <Button variant="primary">Launch</Button>;`}
        />
      ),
    },
    {
      name: 'Markdown',
      description:
        'Pure IR streaming-safe markdown renderer with headings, inline code, links, quotes, and code fences.',
      wide: true,
      render: () => (
        <Markdown>
          {`## Release Summary\nComponents read tokens from \`@kgx/theme\`.\n> Every renderer preserves layout geometry.\n- Zero DOM hacks\n- Full keyboard traversal`}
        </Markdown>
      ),
    },
    {
      name: 'ModelSelector',
      description: 'Searchable popover picker grouping models, providers, and capability badges.',
      render: () => (
        <ModelSelector
          models={[
            {
              id: 'kgx-fast',
              name: 'KGX Fast',
              description: 'Low-latency UI responses',
              badge: 'Fast',
            },
            {
              id: 'kgx-pro',
              name: 'KGX Pro',
              description: 'Multi-step reasoning',
              badge: 'Recommended',
            },
          ]}
        />
      ),
    },
    {
      name: 'PromptInput',
      description:
        'Composable AI composer combining header slots, multiline textarea, token readout, and submit button.',
      wide: true,
      render: () => <PromptInputSpecimen />,
    },
    {
      name: 'PromptSuggestion',
      description:
        'Interactive prompt starter pills feeding selected prompts cleanly into composer state.',
      wide: true,
      render: () => (
        <PromptSuggestion
          suggestions={['Inspect button contracts', 'Compare Aero vs Mizu', 'Audit charts palette']}
        />
      ),
    },
    {
      name: 'Reasoning',
      description: 'Expandable model thought summary collapsing smoothly once streaming finishes.',
      wide: true,
      render: () => (
        <Reasoning defaultOpen duration={2}>
          Checked `segmentedContract` reuse in `AgendaViewSelector` and aligned Lucide icons across
          DOM and WASM.
        </Reasoning>
      ),
    },
    {
      name: 'TextShimmer',
      description: 'Smoothly pulsing status copy for background synthesis steps.',
      render: () => <TextShimmer>Generating cross-renderer scene tree...</TextShimmer>,
    },
  ],
};
