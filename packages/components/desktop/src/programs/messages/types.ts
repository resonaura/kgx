/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import type { Secret } from '../host.js';

/** Supported messaging transport kinds (Telegram excluded by design — uses standalone client). */
export type MessageTransportKind = 'imessage' | 'sms' | 'matrix' | 'signal' | 'xmpp' | 'custom';

export type TapbackKind = 'love' | 'like' | 'dislike' | 'laugh' | 'emphasis' | 'question';

export const TAPBACKS: readonly { readonly kind: TapbackKind; readonly glyph: string }[] = [
  { kind: 'love', glyph: '❤️' },
  { kind: 'like', glyph: '👍' },
  { kind: 'dislike', glyph: '👎' },
  { kind: 'laugh', glyph: '😂' },
  { kind: 'emphasis', glyph: '‼️' },
  { kind: 'question', glyph: '❓' },
];

export interface TransportCapabilities {
  readonly reactions: boolean;
  readonly attachments: boolean;
  readonly typing: boolean;
  readonly readReceipts: boolean;
  readonly groupChat: boolean;
}

export interface TransportHealth {
  readonly id: string;
  readonly kind: MessageTransportKind;
  readonly label: string;
  readonly badgeTone: 'info' | 'success' | 'accent';
  readonly connected: boolean;
  readonly statusText: string;
  readonly accountHandle?: string;
  readonly error?: string;
  readonly capabilities: TransportCapabilities;
}

export interface MessageAttachment {
  readonly id: string;
  readonly name: string;
  readonly mime: string;
  readonly size: number;
  readonly data?: string;
  readonly url?: string;
}

export interface ChatReaction {
  readonly kind: TapbackKind;
  readonly sender: string;
  readonly fromMe: boolean;
  readonly emoji?: string;
}

export interface ChatParticipant {
  readonly handle: string;
  readonly displayName: string;
  readonly initials: string;
  readonly avatarTone: 'accent' | 'info' | 'success' | 'warning' | 'critical';
  readonly avatarUrl?: string;
}

export interface ChatMessage {
  readonly id: string;
  readonly chatId: string;
  readonly transportId: string;
  readonly service: MessageTransportKind;
  readonly senderHandle: string;
  readonly senderName: string;
  readonly fromMe: boolean;
  readonly text: string;
  readonly sentAt: number;
  readonly status: 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
  readonly readAt?: number;
  readonly attachments?: readonly MessageAttachment[];
  readonly reactions?: readonly ChatReaction[];
  readonly replyToId?: string;
  readonly editedAt?: number;
  readonly unsent?: boolean;
}

export interface ChatConversation {
  readonly id: string;
  readonly transportId: string;
  readonly service: MessageTransportKind;
  readonly title: string;
  readonly participants: readonly ChatParticipant[];
  readonly isGroup: boolean;
  readonly lastMessage?: string;
  readonly lastAt: number;
  readonly unreadCount: number;
  readonly pinned: boolean;
  readonly muted: boolean;
  readonly typing?: boolean;
  readonly contactSilenced?: boolean;
}

export interface OutgoingDraft {
  readonly text: string;
  readonly attachments?: readonly MessageAttachment[];
  readonly replyToId?: string;
  readonly service?: MessageTransportKind;
}

export interface TransportEvent {
  readonly kind: 'conversations' | 'message' | 'status';
  readonly transportId: string;
  readonly chatId?: string;
  readonly message?: ChatMessage;
}

/**
 * Pluggable transport adapter interface.
 * Implement this to connect iMessage, SMS/MMS, Matrix, Signal, XMPP, or any custom service.
 */
export interface MessageTransport {
  readonly id: string;
  readonly kind: MessageTransportKind;
  readonly label: string;
  readonly badgeTone: 'info' | 'success' | 'accent';
  readonly capabilities: TransportCapabilities;
  status(): TransportHealth;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  configure?(settings: Readonly<Record<string, string>>): Promise<void>;
  listConversations(): Promise<readonly ChatConversation[]>;
  loadMessages(chatId: string, limit?: number): Promise<readonly ChatMessage[]>;
  sendMessage(chatId: string, draft: OutgoingDraft): Promise<ChatMessage>;
  sendReaction?(
    chatId: string,
    messageId: string,
    kind: TapbackKind,
    remove?: boolean,
    emoji?: string,
  ): Promise<void>;
  editMessage?(chatId: string, messageId: string, text: string): Promise<void>;
  unsendMessage?(chatId: string, messageId: string): Promise<void>;
  searchMessages?(query: string): Promise<readonly ChatMessage[]>;
  startCall?(chatId: string, video: boolean): Promise<string | undefined>;
  startConversation(handles: readonly string[], text?: string): Promise<ChatConversation>;
  subscribe?(listener: (event: TransportEvent) => void): () => void;
  dispose?(): void;
}

export interface MessagesAppleAccount {
  readonly address: () => string;
  readonly signedIn: () => boolean;
  readonly openSettings?: () => void;
  readonly subscribe?: (listener: () => void) => () => void;
}

export interface MessagesHost {
  readonly store?: StorePort;
  readonly secrets?: Secret;
  readonly appleAccount?: MessagesAppleAccount;
  readonly pickFiles?: () => Promise<readonly MessageAttachment[]>;
  readonly saveFile?: (attachment: MessageAttachment) => Promise<void>;
  readonly openLink?: (url: string) => void;
  readonly startCall?: (chatId: string, video: boolean) => Promise<void>;
  readonly notify?: (title: string, body: string, chatId: string) => void;
}

export interface IMessageAccountConfig {
  readonly mode: 'bluebubbles' | 'openbubbles';
  readonly serverUrl: string;
}

export interface MatrixAccountConfig {
  readonly homeserver: string;
  readonly userId?: string;
}

export interface LocalBridgeStatus {
  readonly running: boolean;
  readonly port: number;
  readonly mode: 'unpaired' | 'native-apns' | 'mac-relay' | 'bluebubbles';
  readonly handle: string;
  readonly appleAuthdState: string;
  readonly idsBagOk: boolean;
  readonly apnsConnected: boolean;
  readonly apnsTokenPrefix: string;
  readonly hardwareModel?: string;
  readonly relayKind?: 'mac-relay' | 'bluebubbles';
  readonly relayUrl?: string;
  readonly relayConnected?: boolean;
  readonly relayError?: string;
  readonly chatCount: number;
}

export interface MessagesState {
  readonly sharedFiles?: readonly MessageAttachment[];
  readonly transports: readonly TransportHealth[];
  readonly conversations: readonly ChatConversation[];
  readonly selectedChatId: string | null;
  readonly messages: readonly ChatMessage[];
  readonly loadingMessages: boolean;
  readonly sending: boolean;
  readonly search: string;
  readonly filter: 'all' | MessageTransportKind;
  readonly composing: boolean;
  readonly composeTo: string;
  readonly composeTransportId: string;
  readonly accountsOpen: boolean;
  readonly infoOpen: boolean;
  readonly replyingTo?: ChatMessage | null;
  readonly editingMessage?: ChatMessage | null;
  readonly error?: string;
  readonly imessageConfig: IMessageAccountConfig;
  readonly matrixConfig: MatrixAccountConfig;
  readonly localBridge?: LocalBridgeStatus;
  readonly appleAccountEmail?: string;
}
