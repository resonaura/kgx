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
  type BorderSpec,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { Box, Pressable, Row, Stack, Text } from '../../elements.js';
import { KgxCode } from '../../feedback.js';
import { KgxIcon } from '../../icons/lucide.js';
import { Button } from '../../kit/button.js';
import { Chip, type ChipColor } from '../../display/badge-chip.js';
import { useSay } from '../../provider/language.js';

function subtleBorder(): BorderSpec {
  return { width: 1, style: 'solid', color: colorToken('border') };
}

export interface ChatSourceItem {
  readonly id?: string;
  readonly title: string;
  readonly url: string;
  readonly description?: string;
}

export interface ChatSourceProps {
  readonly index?: number;
  readonly title: string;
  readonly url: string;
  readonly description?: string;
  readonly onPress?: (url: string) => void;
}

export function ChatSource({
  index,
  title,
  url,
  description,
  onPress,
}: ChatSourceProps): React.ReactElement {
  return (
    <Pressable
      onActivate={() => onPress?.(url)}
      style={{
        layout: {
          width: pct(100),
          padding: insets(8, 10),
          display: 'flex',
          direction: 'column',
          gap: px(3),
        },
        material: new SolidMaterial(colorToken('surface')),
        corners: corners(8),
        border: subtleBorder(),
      }}
    >
      <Row gapPx={8} align="center">
        {index !== undefined && (
          <Chip size="sm" variant="soft">
            {index}
          </Chip>
        )}
        <Text size={13} weight={600}>
          {title}
        </Text>
      </Row>
      <Text size={11.5} tone="accent">
        {url}
      </Text>
      {description && (
        <Text size={12} tone="muted">
          {description}
        </Text>
      )}
    </Pressable>
  );
}

const ChatSourcesContext = React.createContext<{
  readonly isOpen: boolean;
  readonly toggle: () => void;
}>({ isOpen: false, toggle: () => {} });

function ChatSourcesRoot({
  sources = [],
  defaultOpen = false,
  onSelect,
  className,
  style,
  children,
}: {
  readonly sources?: readonly ChatSourceItem[];
  readonly defaultOpen?: boolean;
  readonly onSelect?: (url: string) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const [isOpen, setIsOpen] = React.useState(defaultOpen);
  return (
    <ChatSourcesContext.Provider value={{ isOpen, toggle: () => setIsOpen((v) => !v) }}>
      <Stack gapPx={6} className={className} dataKind="chat-sources" style={style}>
        {children ?? (
          <>
            <ChatSourcesTrigger count={sources.length} />
            <ChatSourcesContent>
              {sources.map((s, idx) => (
                <ChatSource
                  key={s.id ?? s.url}
                  index={idx + 1}
                  title={s.title}
                  url={s.url}
                  description={s.description}
                  onPress={onSelect}
                />
              ))}
            </ChatSourcesContent>
          </>
        )}
      </Stack>
    </ChatSourcesContext.Provider>
  );
}

function ChatSourcesTrigger({ count }: { readonly count?: number }): React.ReactElement {
  const { isOpen, toggle } = React.useContext(ChatSourcesContext);
  return (
    <Button size="sm" variant="outline" icon={<KgxIcon name="globe" size={13} />} onPress={toggle}>
      <Row gapPx={5} align="center">
        <Text size={12.5}>{`Sources${count !== undefined ? ` (${count})` : ''}`}</Text>
        <KgxIcon name={isOpen ? 'chevron-up' : 'chevron-down'} size={13} />
      </Row>
    </Button>
  );
}

function ChatSourcesContent({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const { isOpen } = React.useContext(ChatSourcesContext);
  if (!isOpen) return null;
  return <Stack gapPx={6}>{children}</Stack>;
}

export const ChatSources = Object.assign(ChatSourcesRoot, {
  Trigger: ChatSourcesTrigger,
  Content: ChatSourcesContent,
  Header: ChatSourcesTrigger,
  List: ChatSourcesContent,
  Item: ChatSource,
});

export type ChatToolStatus = 'pending' | 'running' | 'completed' | 'error';

const TOOL_TONE: Record<ChatToolStatus, ChipColor> = {
  pending: 'default',
  running: 'accent',
  completed: 'success',
  error: 'danger',
};

const ChatToolContext = React.createContext<{
  readonly isOpen: boolean;
  readonly toggle: () => void;
}>({ isOpen: false, toggle: () => {} });

function ChatToolRoot({
  name,
  status = 'completed',
  input,
  output,
  error,
  durationMs,
  defaultOpen = false,
  className,
  style,
  children,
}: {
  readonly name?: string;
  readonly status?: ChatToolStatus;
  readonly input?: string;
  readonly output?: string;
  readonly error?: string;
  readonly durationMs?: number;
  readonly defaultOpen?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const [isOpen, setIsOpen] = React.useState(defaultOpen || status === 'error');
  return (
    <ChatToolContext.Provider value={{ isOpen, toggle: () => setIsOpen((v) => !v) }}>
      <Box
        className={className}
        dataKind="chat-tool"
        style={composeStyles(
          {
            layout: {
              width: pct(100),
              padding: insets(8, 10),
              display: 'flex',
              direction: 'column',
              gap: px(6),
            },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            corners: corners(10),
            border: subtleBorder(),
          },
          style,
        )}
      >
        {children ?? (
          <>
            <ChatToolTrigger name={name ?? 'tool'} status={status} durationMs={durationMs} />
            <ChatToolContent>
              {input && <ChatToolInput>{input}</ChatToolInput>}
              {output && <ChatToolOutput>{output}</ChatToolOutput>}
              {error && <ChatToolError>{error}</ChatToolError>}
            </ChatToolContent>
          </>
        )}
      </Box>
    </ChatToolContext.Provider>
  );
}

function ChatToolTrigger({
  name,
  status = 'completed',
  durationMs,
}: {
  readonly name: string;
  readonly status?: ChatToolStatus;
  readonly durationMs?: number;
}): React.ReactElement {
  const { isOpen, toggle } = React.useContext(ChatToolContext);
  return (
    <Pressable onActivate={toggle} style={{ layout: { width: pct(100) } }}>
      <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
        <Row gapPx={8} align="center">
          <KgxIcon name="wrench" size={14} />
          <Text size={13} weight={600}>
            {name}
          </Text>
          <Chip size="sm" color={TOOL_TONE[status]} variant="soft">
            {status}
          </Chip>
        </Row>
        <Row gapPx={8} align="center">
          {durationMs !== undefined && <Text size={11} tone="muted">{`${durationMs}ms`}</Text>}
          <KgxIcon name={isOpen ? 'chevron-down' : 'chevron-right'} size={14} />
        </Row>
      </Row>
    </Pressable>
  );
}

function ChatToolContent({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const { isOpen } = React.useContext(ChatToolContext);
  if (!isOpen) return null;
  return <Stack gapPx={6}>{children}</Stack>;
}

function ChatToolInput({ children }: { readonly children?: React.ReactNode }): React.ReactElement {
  return (
    <Stack gapPx={3}>
      <Text size={11} weight={600} tone="muted">
        Input
      </Text>
      <KgxCode block>{children}</KgxCode>
    </Stack>
  );
}

function ChatToolOutput({ children }: { readonly children?: React.ReactNode }): React.ReactElement {
  return (
    <Stack gapPx={3}>
      <Text size={11} weight={600} tone="muted">
        Output
      </Text>
      <KgxCode block>{children}</KgxCode>
    </Stack>
  );
}

function ChatToolError({ children }: { readonly children?: React.ReactNode }): React.ReactElement {
  return (
    <Box
      style={{
        layout: { padding: insets(6, 8) },
        material: new SolidMaterial(rgba(220, 38, 38, 0.1)),
        corners: corners(6),
      }}
    >
      <Text size={12} tone="critical">
        {children}
      </Text>
    </Box>
  );
}

export const ChatTool = Object.assign(ChatToolRoot, {
  Trigger: ChatToolTrigger,
  Content: ChatToolContent,
  Input: ChatToolInput,
  Output: ChatToolOutput,
  Error: ChatToolError,
});

export function ChatToolGroup({
  title: ownTitle,
  className,
  style,
  children,
}: {
  readonly title?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const title = ownTitle ?? t('Tool calls');
  return (
    <Stack gapPx={6} className={className} dataKind="chat-tool-group" style={style}>
      <Text size={11.5} weight={600} tone="muted">
        {title}
      </Text>
      {children}
    </Stack>
  );
}

export interface ChatAttachmentProps {
  readonly id?: string;
  readonly name: string;
  readonly sizeLabel?: string;
  readonly mimeType?: string;
  readonly previewSrc?: string;
  readonly onRemove?: () => void;
}

export function ChatAttachment({
  name,
  sizeLabel,
  onRemove,
}: ChatAttachmentProps): React.ReactElement {
  return (
    <Row
      gapPx={6}
      align="center"
      style={{
        layout: { padding: insets(4, 8) },
        material: new SolidMaterial(colorToken('surfaceSecondary')),
        corners: corners(8),
        border: subtleBorder(),
      }}
    >
      <KgxIcon name="paperclip" size={13} />
      <Text size={12.5} weight={500}>
        {name}
      </Text>
      {sizeLabel && (
        <Text size={11} tone="muted">
          {sizeLabel}
        </Text>
      )}
      {onRemove && (
        <Pressable ariaLabel={`Remove ${name}`} onActivate={onRemove}>
          <KgxIcon name="close" size={12} />
        </Pressable>
      )}
    </Row>
  );
}

export function ChatAttachmentGroup({
  children,
  className,
  style,
}: {
  readonly children?: React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <Row gapPx={6} wrap className={className} style={style}>
      {children}
    </Row>
  );
}

export function ChatAttachmentInput({
  label: ownLabel,
  onAddAttachment,
}: {
  readonly label?: string;
  readonly onAddAttachment?: (item: ChatAttachmentProps) => void;
}): React.ReactElement {
  const t = useSay();
  const label = ownLabel ?? t('Attach');
  return (
    <Button
      size="sm"
      variant="ghost"
      icon={<KgxIcon name="paperclip" size={14} />}
      onPress={() =>
        onAddAttachment?.({
          id: `att-${Date.now()}`,
          name: 'context-file.txt',
          sizeLabel: '2 KB',
        })
      }
    >
      {label}
    </Button>
  );
}
