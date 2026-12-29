/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  SolidMaterial,
  transparentColor,
  type BorderSpec,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { Box, Row, Stack, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { Button } from '../../kit/button.js';
import { Avatar } from '../../display/avatar.js';
import { Tooltip } from '../../overlay/tooltip.js';
import { Markdown } from './markdown.js';
import { useSay } from '../../provider/language.js';

function subtleBorder(): BorderSpec {
  return { width: 1, style: 'solid', color: colorToken('border') };
}

export type ChatRole = 'user' | 'assistant' | 'system';

const ChatMessageContext = React.createContext<{ readonly role: ChatRole }>({ role: 'assistant' });

export interface ChatMessageProps {
  readonly role?: ChatRole;
  readonly variant?: 'flat' | 'contained' | 'ghost';
  readonly name?: string;
  readonly avatarSrc?: string;
  readonly timestamp?: string;
  readonly isStreaming?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function initialsFromName(name?: string, role: ChatRole = 'assistant'): string {
  if (!name) return role === 'user' ? 'U' : role === 'system' ? 'S' : 'AI';
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

function ChatMessageRoot({
  role = 'assistant',
  variant = 'flat',
  name,
  avatarSrc,
  timestamp,
  isStreaming = false,
  className,
  style,
  children,
}: ChatMessageProps): React.ReactElement {
  const isUser = role === 'user';
  const hasStructured = typeof children !== 'string';
  const bubbleBg =
    variant === 'ghost'
      ? transparentColor
      : isUser
        ? colorToken('accent')
        : variant === 'contained'
          ? colorToken('surfaceSecondary')
          : transparentColor;

  return (
    <ChatMessageContext.Provider value={{ role }}>
      <Row
        gapPx={10}
        align="start"
        justify={isUser ? 'end' : 'start'}
        className={className}
        dataKind={`chat-message-${role}`}
        style={composeStyles({ layout: { width: pct(100) } }, style)}
      >
        {!isUser && (name || avatarSrc) && (
          <ChatMessageAvatar name={name ?? (role === 'system' ? 'S' : 'AI')} src={avatarSrc} />
        )}
        <Stack
          gapPx={4}
          align={isUser ? 'end' : 'start'}
          style={{ layout: { maxWidth: pct(84), flexShrink: 1 } }}
        >
          {(name || timestamp) && (
            <Row gapPx={8} align="center">
              {name && (
                <Text size={12} weight={600} tone="muted">
                  {name}
                </Text>
              )}
              {timestamp && <ChatMessageTimestamp>{timestamp}</ChatMessageTimestamp>}
            </Row>
          )}
          <Box
            style={{
              layout: { padding: variant === 'ghost' ? insets(0) : insets(10, 14) },
              material: new SolidMaterial(bubbleBg),
              corners: corners(14),
              ...(variant === 'contained' && !isUser ? { border: subtleBorder() } : {}),
              ...(variant !== 'ghost' && isUser
                ? { typography: { color: colorToken('accentForeground') } }
                : {}),
            }}
          >
            {hasStructured ? (
              children
            ) : (
              <ChatMessageContent isStreaming={isStreaming}>{children}</ChatMessageContent>
            )}
          </Box>
        </Stack>
        {isUser && (name || avatarSrc) && <ChatMessageAvatar name={name ?? 'U'} src={avatarSrc} />}
      </Row>
    </ChatMessageContext.Provider>
  );
}

function ChatMessageAvatar({
  src,
  name,
  size = 'sm',
}: {
  readonly src?: string;
  readonly name?: string;
  readonly size?: 'sm' | 'md' | 'lg';
}): React.ReactElement {
  return (
    <Avatar size={size}>
      {src ? <Avatar.Image src={src} alt={name ?? 'Avatar'} /> : null}
      <Avatar.Fallback>{initialsFromName(name)}</Avatar.Fallback>
    </Avatar>
  );
}

function ChatMessageContent({
  isStreaming = false,
  className,
  style,
  children,
}: {
  readonly isStreaming?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { role } = React.useContext(ChatMessageContext);
  if (typeof children === 'string') {
    if (role === 'user') {
      return (
        <Text className={className} size={13.5} style={composeStyles({ opacity: 0.98 }, style)}>
          {children}
        </Text>
      );
    }
    return (
      <Markdown className={className} style={style} isStreaming={isStreaming}>
        {children}
      </Markdown>
    );
  }
  return (
    <Box className={className} style={style}>
      {children}
    </Box>
  );
}

function ChatMessageBody({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack gapPx={6} className={className} style={style}>
      {children}
    </Stack>
  );
}

function ChatMessageTimestamp({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={11} tone="muted">
      {children}
    </Text>
  );
}

export interface ChatMessageActionsProps {
  readonly textToCopy?: string;
  readonly onCopy?: () => void;
  readonly onRegenerate?: () => void;
  readonly onFeedback?: (positive: boolean) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function ChatMessageActionsRoot({
  textToCopy,
  onCopy,
  onRegenerate,
  onFeedback,
  className,
  style,
  children,
}: ChatMessageActionsProps): React.ReactElement {
  const t = useSay();
  const [copied, setCopied] = React.useState(false);
  const [vote, setVote] = React.useState<'up' | 'down' | null>(null);

  const handleCopy = React.useCallback(() => {
    if (textToCopy) {
      const clip = (
        globalThis as { navigator?: { clipboard?: { writeText?: (s: string) => Promise<void> } } }
      ).navigator?.clipboard;
      if (clip?.writeText) void clip.writeText(textToCopy);
    }
    onCopy?.();
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }, [textToCopy, onCopy]);

  return (
    <Row gapPx={4} align="center" className={className} style={style}>
      {children}
      {(onCopy || textToCopy) && (
        <ChatMessageActionItem label={copied ? t('Copied') : t('Copy')} onPress={handleCopy}>
          <KgxIcon name={copied ? 'check' : 'copy'} size={14} />
        </ChatMessageActionItem>
      )}
      {onRegenerate && (
        <ChatMessageActionItem label={t('Regenerate')} onPress={onRegenerate}>
          <KgxIcon name="refresh" size={14} />
        </ChatMessageActionItem>
      )}
      {onFeedback && (
        <>
          <ChatMessageActionItem
            label={t('Helpful')}
            isActive={vote === 'up'}
            onPress={() => {
              setVote('up');
              onFeedback(true);
            }}
          >
            <KgxIcon name="thumbs-up" size={14} />
          </ChatMessageActionItem>
          <ChatMessageActionItem
            label={t('Not helpful')}
            isActive={vote === 'down'}
            onPress={() => {
              setVote('down');
              onFeedback(false);
            }}
          >
            <KgxIcon name="thumbs-down" size={14} />
          </ChatMessageActionItem>
        </>
      )}
    </Row>
  );
}

function ChatMessageActionItem({
  label,
  isActive = false,
  onPress,
  children,
}: {
  readonly label: string;
  readonly isActive?: boolean;
  readonly onPress?: () => void;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Tooltip>
      <Tooltip.Trigger>
        <Button
          size="sm"
          variant={isActive ? 'secondary' : 'ghost'}
          aria-label={label}
          onPress={onPress}
        >
          {children ?? label}
        </Button>
      </Tooltip.Trigger>
      <Tooltip.Content>{label}</Tooltip.Content>
    </Tooltip>
  );
}

export const ChatMessageActions = Object.assign(ChatMessageActionsRoot, {
  Item: ChatMessageActionItem,
});

export const ChatMessage = Object.assign(ChatMessageRoot, {
  Avatar: ChatMessageAvatar,
  Content: ChatMessageContent,
  Body: ChatMessageBody,
  Actions: ChatMessageActions,
  Timestamp: ChatMessageTimestamp,
});
