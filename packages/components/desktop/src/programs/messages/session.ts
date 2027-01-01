/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../core/value.js';
import {
  applyReactionToggle,
  initialMessagesState,
  mergeConversations,
  readMessagesPrefs,
  readMessagesSecrets,
  sameOwnReaction,
  unrefTimer,
  writeMessagesPrefs,
  writeMessagesSecrets,
  type PersistedSecrets,
} from './prefs.js';
import { IMessageTransport } from './transports.js';
import type {
  ChatConversation,
  IMessageAccountConfig,
  MatrixAccountConfig,
  MessageAttachment,
  MessagesHost,
  MessagesState,
  MessageTransport,
  MessageTransportKind,
  TapbackKind,
} from './types.js';

const POLL_ACTIVE_MS = 5_000;
const POLL_BG_MS = 30_000;

/**
 * Unified multi-transport Messages session.
 * Hosts iMessage, SMS/MMS, Matrix, and any future registered `MessageTransport` plugins.
 */
export class MessagesSession {
  readonly state = createValue<MessagesState>(initialMessagesState());

  private readonly registry = new Map<string, MessageTransport>();
  private readonly unsubs = new Map<string, () => void>();
  private unsubApple?: () => void;
  private pinnedIds = new Set<string>();
  private mutedIds = new Set<string>();
  private secretsCache: PersistedSecrets = {};
  private pollTimer: ReturnType<typeof setInterval> | undefined;
  private active = true;
  private refreshing = false;

  constructor(
    readonly host: MessagesHost = {},
    initialTransports: readonly MessageTransport[] = [],
  ) {
    this.loadPrefs();
    const syncApple = (): void => {
      const acct = this.host.appleAccount;
      this.set({ appleAccountEmail: acct?.signedIn() ? acct.address() : '' });
    };
    syncApple();
    this.unsubApple = this.host.appleAccount?.subscribe?.(syncApple);
    for (const transport of initialTransports) this.registerTransport(transport);
  }

  openAppleSettings(): void {
    this.host.appleAccount?.openSettings?.();
  }

  private set(patch: Partial<MessagesState>): void {
    this.state.set((prev) => ({ ...prev, ...patch }));
  }

  private loadPrefs(): void {
    const p = readMessagesPrefs(this.host);
    if (!p) return;
    this.pinnedIds = new Set(p.pinnedIds ?? []);
    this.mutedIds = new Set(p.mutedIds ?? []);
    this.set({
      ...(p.imessage ? { imessageConfig: p.imessage } : {}),
      ...(p.matrix ? { matrixConfig: p.matrix } : {}),
    });
  }

  private savePrefs(): void {
    const { imessageConfig: imessage, matrixConfig: matrix } = this.state.state();
    writeMessagesPrefs(this.host, {
      pinnedIds: [...this.pinnedIds],
      mutedIds: [...this.mutedIds],
      imessage,
      matrix,
    });
  }

  private async loadSecrets(): Promise<PersistedSecrets> {
    this.secretsCache = await readMessagesSecrets(this.host);
    return this.secretsCache;
  }

  private async saveSecrets(patch: Partial<PersistedSecrets>): Promise<void> {
    this.secretsCache = { ...this.secretsCache, ...patch };
    await writeMessagesSecrets(this.host, this.secretsCache);
  }

  /** Registers a messaging transport (iMessage, SMS, Matrix, Signal, XMPP, or custom plugin). */
  registerTransport(transport: MessageTransport): void {
    this.unregisterTransport(transport.id);
    this.registry.set(transport.id, transport);
    const unsub = transport.subscribe?.((event) => {
      this.syncHealth();
      if (event.kind === 'conversations' || event.kind === 'message') {
        void this.refresh();
      }
    });
    if (unsub) this.unsubs.set(transport.id, unsub);
    this.syncHealth();
  }

  unregisterTransport(id: string): void {
    this.unsubs.get(id)?.();
    this.unsubs.delete(id);
    this.registry.get(id)?.dispose?.();
    this.registry.delete(id);
    this.syncHealth();
  }

  private syncHealth(): void {
    const transports = [...this.registry.values()].map((t) => t.status());
    const imsg = this.registry.get('imessage');
    const localBridge = imsg instanceof IMessageTransport ? imsg.bridgeStatus() : undefined;
    const firstConnected =
      transports.find((t) => t.connected)?.id ?? transports[0]?.id ?? 'imessage';
    this.set({
      transports,
      ...(localBridge ? { localBridge } : {}),
      composeTransportId: this.registry.has(this.state.state().composeTransportId)
        ? this.state.state().composeTransportId
        : firstConnected,
    });
  }

  async attachLocalBridge(url: string, token: string): Promise<void> {
    await this.registry
      .get('imessage')
      ?.configure?.({ mode: 'openbubbles', serverUrl: url, password: token })
      .catch(() => undefined);
    this.syncHealth();
    await this.refresh();
  }

  private selected(): {
    readonly conv: ChatConversation | undefined;
    readonly transport: MessageTransport | undefined;
  } {
    const st = this.state.state();
    const conv = st.conversations.find((c) => c.id === st.selectedChatId);
    return { conv, transport: conv ? this.registry.get(conv.transportId) : undefined };
  }

  private async runBridge(
    fn: (imsg: IMessageTransport) => Promise<MessagesState['localBridge']>,
    require = true,
  ): Promise<void> {
    const imsg = this.registry.get('imessage');
    if (!(imsg instanceof IMessageTransport)) {
      if (require) throw new Error('Local iMessage bridge is unavailable.');
      return;
    }
    const st = await fn(imsg);
    if (st) this.set({ localBridge: st });
    this.syncHealth();
    await this.refresh();
  }

  async pairLocalHardware(code: string): Promise<void> {
    await this.runBridge((t) => t.pairHardware(code));
  }

  async pairLocalRelay(
    kind: 'mac-relay' | 'bluebubbles',
    url: string,
    secret: string,
  ): Promise<void> {
    await this.runBridge((t) => t.pairRelay(kind, url, secret));
  }

  async unpairLocalBridge(): Promise<void> {
    await this.runBridge((t) => t.unpairBridge(), false);
  }

  async start(): Promise<void> {
    const secrets = await this.loadSecrets();
    const { imessageConfig: im, matrixConfig: mx } = this.state.state();
    if (im.serverUrl) {
      await this.registry
        .get('imessage')
        ?.configure?.({
          mode: im.mode,
          serverUrl: im.serverUrl,
          password: secrets.imessagePassword ?? '',
        })
        .catch(() => undefined);
    }
    if (mx.homeserver && secrets.matrixToken) {
      await this.registry
        .get('matrix')
        ?.configure?.({ homeserver: mx.homeserver, token: secrets.matrixToken })
        .catch(() => undefined);
    }
    this.syncHealth();
    await this.refresh();
    this.restartPoll();
  }

  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    this.restartPoll();
    if (active) void this.refresh();
  }

  private restartPoll(): void {
    if (this.pollTimer !== undefined) clearInterval(this.pollTimer);
    this.pollTimer = setInterval(
      () => {
        void this.refresh();
      },
      this.active ? POLL_ACTIVE_MS : POLL_BG_MS,
    );
    unrefTimer(this.pollTimer);
  }

  async refresh(): Promise<void> {
    if (this.refreshing) return;
    this.refreshing = true;
    try {
      const lists = await Promise.all(
        [...this.registry.values()].map((t) => t.listConversations().catch(() => [])),
      );
      const merged = mergeConversations(lists, this.pinnedIds, this.mutedIds);
      const prevSelected = this.state.state().selectedChatId;
      const selectedChatId =
        prevSelected && merged.some((c) => c.id === prevSelected)
          ? prevSelected
          : (merged[0]?.id ?? null);
      this.syncHealth();
      this.set({ conversations: merged, selectedChatId });
      if (selectedChatId) {
        const conv = merged.find((c) => c.id === selectedChatId);
        const transport = conv ? this.registry.get(conv.transportId) : undefined;
        if (transport) {
          const msgs = await transport.loadMessages(selectedChatId).catch(() => null);
          if (msgs && this.state.state().selectedChatId === selectedChatId) {
            this.set({ messages: msgs });
          }
        }
      }
    } finally {
      this.refreshing = false;
    }
  }

  async selectChat(chatId: string | null): Promise<void> {
    this.set({
      selectedChatId: chatId,
      composing: false,
      replyingTo: null,
      editingMessage: null,
      error: undefined,
    });
    if (!chatId) return this.set({ messages: [] });
    const { transport } = this.selected();
    if (!transport) return;
    this.set({ loadingMessages: true });
    try {
      const messages = await transport.loadMessages(chatId);
      if (this.state.state().selectedChatId === chatId) {
        this.set({
          messages,
          conversations: this.state
            .state()
            .conversations.map((c) => (c.id === chatId ? { ...c, unreadCount: 0 } : c)),
        });
      }
    } catch (err) {
      this.set({ error: err instanceof Error ? err.message : String(err) });
    } finally {
      this.set({ loadingMessages: false });
    }
  }

  async send(text: string, attachments: readonly MessageAttachment[] = []): Promise<void> {
    const clean = text.trim();
    if (!clean && attachments.length === 0) return;
    const st = this.state.state();
    this.set({ sending: true, error: undefined });
    try {
      if (st.composing) {
        const handles = st.composeTo
          .split(/[,;]/)
          .map((h) => h.trim())
          .filter(Boolean);
        if (handles.length === 0) return;
        const transport = this.registry.get(st.composeTransportId);
        if (!transport) throw new Error('No connected transport selected.');
        const created = await transport.startConversation(handles, clean);
        const msgs = await transport.loadMessages(created.id).catch(() => []);
        this.set({
          composing: false,
          composeTo: '',
          conversations: [created, ...st.conversations.filter((c) => c.id !== created.id)],
          selectedChatId: created.id,
          messages: msgs,
        });
        return;
      }
      if (st.editingMessage) {
        await this.editMessage(st.editingMessage.id, clean);
        this.set({ editingMessage: null });
        return;
      }
      const conv = st.conversations.find((c) => c.id === st.selectedChatId);
      const transport = conv ? this.registry.get(conv.transportId) : undefined;
      if (!conv || !transport) return;
      const sent = await transport.sendMessage(conv.id, {
        text: clean,
        ...(attachments.length > 0 ? { attachments } : {}),
        ...(st.replyingTo ? { replyToId: st.replyingTo.id } : {}),
      });
      this.set({
        replyingTo: null,
        messages: [...this.state.state().messages, sent],
        conversations: this.state
          .state()
          .conversations.map((c) =>
            c.id === conv.id
              ? { ...c, lastMessage: clean || attachments[0]?.name || '', lastAt: sent.sentAt }
              : c,
          )
          .toSorted((a, b) => b.lastAt - a.lastAt),
      });
    } catch (err) {
      this.set({ error: err instanceof Error ? err.message : String(err) });
    } finally {
      this.set({ sending: false });
    }
  }

  async toggleTapback(messageId: string, kind: TapbackKind, emoji?: string): Promise<void> {
    const { conv, transport } = this.selected();
    if (!conv || !transport?.sendReaction) return;
    const msg = this.state.state().messages.find((m) => m.id === messageId);
    const has = Boolean(msg?.reactions?.some((r) => sameOwnReaction(r, kind, emoji)));
    await transport.sendReaction(conv.id, messageId, kind, has, emoji).catch(() => undefined);
    this.set({
      messages: applyReactionToggle(this.state.state().messages, messageId, kind, has, emoji),
    });
  }

  async editMessage(messageId: string, text: string): Promise<void> {
    const { conv, transport } = this.selected();
    const clean = text.trim();
    if (!conv || !clean) return;
    await transport?.editMessage?.(conv.id, messageId, clean);
    const editedAt = Date.now();
    this.set({
      messages: this.state
        .state()
        .messages.map((m) => (m.id === messageId ? { ...m, text: clean, editedAt } : m)),
    });
  }

  async unsendMessage(messageId: string): Promise<void> {
    const { conv, transport } = this.selected();
    if (!conv) return;
    await transport?.unsendMessage?.(conv.id, messageId);
    this.set({
      messages: this.state
        .state()
        .messages.map((m) => (m.id === messageId ? { ...m, text: '', unsent: true } : m)),
    });
  }

  async startCall(video: boolean): Promise<void> {
    const { conv, transport } = this.selected();
    if (!conv) return;
    if (this.host.startCall) return void (await this.host.startCall(conv.id, video));
    const url = await transport?.startCall?.(conv.id, video);
    if (url) this.host.openLink?.(url);
  }

  setReplyingTo(replyingTo: MessagesState['replyingTo']): void {
    this.set({ replyingTo, editingMessage: null });
  }
  setEditingMessage(editingMessage: MessagesState['editingMessage']): void {
    this.set({ editingMessage, replyingTo: null });
  }

  private async applyAccount(
    id: 'imessage' | 'matrix',
    patch: Partial<MessagesState>,
    secret: Partial<PersistedSecrets>,
    settings?: Readonly<Record<string, string>>,
  ): Promise<void> {
    this.set({ ...patch, error: undefined });
    this.savePrefs();
    await this.saveSecrets(secret);
    const tr = this.registry.get(id);
    if (settings) await tr?.configure?.(settings);
    else await tr?.disconnect();
    this.syncHealth();
    await this.refresh();
  }

  configureIMessage(
    mode: 'bluebubbles' | 'openbubbles',
    serverUrl: string,
    password: string,
  ): Promise<void> {
    const config: IMessageAccountConfig = { mode, serverUrl: serverUrl.trim() };
    return this.applyAccount(
      'imessage',
      { imessageConfig: config },
      { imessagePassword: password },
      { mode, serverUrl: config.serverUrl, password },
    );
  }

  disconnectIMessage(): Promise<void> {
    return this.applyAccount(
      'imessage',
      { imessageConfig: { mode: 'bluebubbles', serverUrl: '' } },
      { imessagePassword: '' },
    );
  }

  configureMatrix(homeserver: string, token: string): Promise<void> {
    const config: MatrixAccountConfig = { homeserver: homeserver.trim() };
    return this.applyAccount(
      'matrix',
      { matrixConfig: config },
      { matrixToken: token.trim() },
      { homeserver: config.homeserver, token: token.trim() },
    );
  }

  disconnectMatrix(): Promise<void> {
    return this.applyAccount('matrix', { matrixConfig: { homeserver: '' } }, { matrixToken: '' });
  }

  private toggleFlag(chatId: string, set: Set<string>, field: 'pinned' | 'muted'): void {
    if (set.has(chatId)) set.delete(chatId);
    else set.add(chatId);
    this.savePrefs();
    this.set({
      conversations: this.state
        .state()
        .conversations.map((c) => (c.id === chatId ? { ...c, [field]: set.has(chatId) } : c)),
    });
  }

  togglePin(chatId: string): void {
    this.toggleFlag(chatId, this.pinnedIds, 'pinned');
  }
  toggleMute(chatId: string): void {
    this.toggleFlag(chatId, this.mutedIds, 'muted');
  }

  setSearch(search: string): void {
    this.set({ search });
  }
  setFilter(filter: 'all' | MessageTransportKind): void {
    this.set({ filter });
  }
  startCompose(to = ''): void {
    this.set({ composing: true, composeTo: to, error: undefined });
  }
  setComposeTo(composeTo: string): void {
    this.set({ composeTo });
  }
  setComposeTransport(composeTransportId: string): void {
    this.set({ composeTransportId });
  }
  setAccountsOpen(accountsOpen: boolean): void {
    this.set({ accountsOpen });
  }
  setInfoOpen(infoOpen: boolean): void {
    this.set({ infoOpen });
  }

  dispose(): void {
    this.unsubApple?.();
    this.unsubApple = undefined;
    if (this.pollTimer !== undefined) {
      clearInterval(this.pollTimer);
      this.pollTimer = undefined;
    }
    for (const unsub of this.unsubs.values()) unsub();
    this.unsubs.clear();
    for (const t of this.registry.values()) t.dispose?.();
  }
}
