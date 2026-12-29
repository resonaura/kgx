/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { pct, px, insets, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { Box, Row, ScrollView, Stack, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { Button } from '../../kit/button.js';
import { ChatMessage } from './chat-messages.js';
import { useSay } from '../../provider/language.js';

const ChatConversationContext = React.createContext<{
  readonly isAtBottom: boolean;
  readonly scrollToBottom: () => void;
}>({ isAtBottom: true, scrollToBottom: () => {} });

export function useChatConversation() {
  return React.useContext(ChatConversationContext);
}

function ChatConversationRoot({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const [isAtBottom, setIsAtBottom] = React.useState(true);
  const [scrollVersion, setScrollVersion] = React.useState(0);
  const scrollToBottom = React.useCallback(() => {
    setIsAtBottom(true);
    setScrollVersion((v) => v + 1);
  }, []);

  return (
    <ChatConversationContext.Provider value={{ isAtBottom, scrollToBottom }}>
      <Box
        className={className}
        dataKind={`chat-conversation-${scrollVersion}`}
        style={composeStyles(
          {
            layout: {
              display: 'flex',
              direction: 'column',
              width: pct(100),
              flexGrow: 1,
              minHeight: px(0),
            },
          },
          style,
        )}
      >
        {children}
      </Box>
    </ChatConversationContext.Provider>
  );
}

function ChatConversationScrollArea({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <ScrollView
      className={className}
      style={composeStyles(
        { layout: { flexGrow: 1, width: pct(100), padding: insets(12) } },
        style,
      )}
    >
      <Stack gapPx={12} style={{ layout: { width: pct(100) } }}>
        {children}
      </Stack>
    </ScrollView>
  );
}

function ChatConversationContent({
  children,
  className,
  style,
}: {
  readonly children?: React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <Stack gapPx={12} className={className} style={style}>
      {children}
    </Stack>
  );
}

function ChatConversationScrollToBottom({
  label: ownLabel,
}: {
  readonly label?: string;
}): React.ReactElement {
  const t = useSay();
  const label = ownLabel ?? t('Jump to latest');
  const { scrollToBottom } = useChatConversation();
  return (
    <Row justify="center" style={{ layout: { padding: insets(6) } }}>
      <Button
        size="sm"
        variant="secondary"
        icon={<KgxIcon name="arrow-down" size={14} />}
        onPress={scrollToBottom}
      >
        {label}
      </Button>
    </Row>
  );
}

export const ChatConversation = Object.assign(ChatConversationRoot, {
  ScrollArea: ChatConversationScrollArea,
  Content: ChatConversationContent,
  ScrollToBottom: ChatConversationScrollToBottom,
});

export interface ChatListItem {
  readonly id: string;
  readonly role: 'user' | 'assistant' | 'system';
  readonly name?: string;
  readonly content: string;
  readonly timestamp?: string;
  readonly group?: string;
}

function ChatListViewRoot({
  messages = [],
  renderMessage,
  emptyState,
  className,
  style,
  children,
}: {
  readonly messages?: readonly ChatListItem[];
  readonly renderMessage?: (msg: ChatListItem) => React.ReactNode;
  readonly emptyState?: React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack gapPx={10} className={className} dataKind="chat-list-view" style={style}>
      {children ??
        (messages.length === 0
          ? (emptyState ?? <ChatListEmpty />)
          : messages.map((m) =>
              renderMessage ? (
                <React.Fragment key={m.id}>{renderMessage(m)}</React.Fragment>
              ) : (
                <ChatMessage key={m.id} role={m.role} name={m.name} timestamp={m.timestamp}>
                  {m.content}
                </ChatMessage>
              ),
            ))}
    </Stack>
  );
}

function ChatListGroup({
  title,
  children,
}: {
  readonly title?: string;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack gapPx={8}>
      {title && (
        <Text size={11.5} weight={600} tone="muted">
          {title}
        </Text>
      )}
      {children}
    </Stack>
  );
}

function ChatListEmpty({ label: ownLabel }: { readonly label?: string }): React.ReactElement {
  const t = useSay();
  const label = ownLabel ?? t('Start a conversation');
  return (
    <Box style={{ layout: { padding: insets(24) } }}>
      <Text size={13} tone="muted" style={{ typography: { align: 'center' } }}>
        {label}
      </Text>
    </Box>
  );
}

export const ChatListView = Object.assign(ChatListViewRoot, {
  Group: ChatListGroup,
  Item: ChatMessage,
  Empty: ChatListEmpty,
});

export interface PromptSuggestionItem {
  readonly id?: string;
  readonly label: string;
  readonly prompt?: string;
}

function PromptSuggestionRoot({
  suggestions = [],
  onSelect,
  className,
  style,
  children,
}: {
  readonly suggestions?: readonly (string | PromptSuggestionItem)[];
  readonly onSelect?: (prompt: string) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row gapPx={8} wrap className={className} dataKind="prompt-suggestion" style={style}>
      {children ??
        suggestions.map((s, idx) => {
          const item = typeof s === 'string' ? { id: String(idx), label: s, prompt: s } : s;
          return (
            <PromptSuggestionItemView
              key={item.id ?? item.label}
              onPress={() => onSelect?.(item.prompt ?? item.label)}
            >
              {item.label}
            </PromptSuggestionItemView>
          );
        })}
    </Row>
  );
}

function PromptSuggestionGroup({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row gapPx={8} wrap>
      {children}
    </Row>
  );
}

function PromptSuggestionItemView({
  onPress,
  children,
}: {
  readonly onPress?: () => void;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Button size="sm" variant="outline" onPress={onPress}>
      {children}
    </Button>
  );
}

export const PromptSuggestion = Object.assign(PromptSuggestionRoot, {
  Group: PromptSuggestionGroup,
  Item: PromptSuggestionItemView,
});
