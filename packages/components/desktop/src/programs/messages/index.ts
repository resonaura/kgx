/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { MessagesApp } from './app.js';
export { DemoMessagesTransport } from './demo-transport.js';
export { MESSAGES } from './entry.js';
export { messagesIcon } from './icon.js';
export { messagesMenus } from './menus.js';
export { MessagesSession } from './session.js';
export { MatrixTransport, SmsBridgeTransport } from './matrix-sms.js';
export { IMessageTransport, initialsOf, toneOf } from './transports.js';
export {
  TAPBACKS,
  type ChatConversation,
  type ChatMessage,
  type ChatParticipant,
  type ChatReaction,
  type IMessageAccountConfig,
  type LocalBridgeStatus,
  type MatrixAccountConfig,
  type MessageAttachment,
  type MessagesHost,
  type MessagesState,
  type MessageTransport,
  type MessageTransportKind,
  type OutgoingDraft,
  type TapbackKind,
  type TransportCapabilities,
  type TransportEvent,
  type TransportHealth,
} from './types.js';
