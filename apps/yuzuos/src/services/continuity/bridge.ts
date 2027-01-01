/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  createValue,
  evaluateFocusFilter,
  INITIAL_CONTINUITY_STATE,
  INITIAL_FOCUS_STATE,
  type ContinuityPort,
  type ContinuityState,
  type FocusConfigPatch,
  type FocusModeId,
  type FocusOrigin,
  type FocusPort,
  type FocusState,
  type SharedClipboardState,
} from '@kgx/desktop';
import type { Compositor } from '@kgx/spaces';
import type { Notices } from '../notices.js';
import type { EcosystemSupervisor } from './supervisor.js';

function mapFocus(raw: Record<string, unknown>, prev: FocusState): FocusState {
  const smtpRaw = (raw.smtp ?? {}) as Record<string, unknown>;
  const mode = String(raw.mode_id ?? prev.modeId) as FocusModeId;
  return {
    modeId: mode,
    active: Boolean(raw.active),
    updatedAtMs: Number(raw.updated_at_ms ?? Date.now()),
    origin: (raw.origin === 'ios' || raw.origin === 'haus' ? raw.origin : 'yuzu') as FocusOrigin,
    shareStatus: typeof raw.share_status === 'boolean' ? raw.share_status : prev.shareStatus,
    allowedApps: Array.isArray(raw.allowed_apps) ? raw.allowed_apps.map(String) : prev.allowedApps,
    allowedContacts: Array.isArray(raw.allowed_contacts)
      ? raw.allowed_contacts.map(String)
      : prev.allowedContacts,
    outboundTrigger: String(
      raw.outbound_trigger ?? prev.outboundTrigger,
    ) as FocusState['outboundTrigger'],
    btDeviceAddress: String(raw.bt_device_address ?? prev.btDeviceAddress),
    smtp: {
      host: String(smtpRaw.host ?? prev.smtp.host),
      port: Number(smtpRaw.port ?? prev.smtp.port) || 587,
      from: String(smtpRaw.from ?? prev.smtp.from),
      to: String(smtpRaw.to ?? prev.smtp.to),
      username: String(smtpRaw.username ?? prev.smtp.username),
    },
    hausUrl: String(raw.haus_url ?? prev.hausUrl),
    webhookToken: String(raw.webhook_token ?? prev.webhookToken),
    webhookPort: Number(raw.webhook_port ?? prev.webhookPort) || 8791,
    suppressedEchoes: Number(raw.suppressed_echoes ?? prev.suppressedEchoes) || 0,
    contactSilenced:
      typeof raw.contact_silenced === 'object' && raw.contact_silenced !== null
        ? (raw.contact_silenced as Record<string, boolean>)
        : prev.contactSilenced,
  };
}

function mapClipboard(
  raw: Record<string, unknown>,
  prev: SharedClipboardState,
): SharedClipboardState {
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : prev.enabled,
    rapportPort: Number(raw.rapport_port ?? prev.rapportPort) || 0,
    bleVersionBit: Boolean(raw.ble_version_bit),
    localMimes: Array.isArray(raw.local_mimes) ? raw.local_mimes.map(String) : prev.localMimes,
    activeRemoteOffer: typeof raw.active_remote_offer === 'string' ? raw.active_remote_offer : null,
    activeRemotePeer: typeof raw.active_remote_peer === 'string' ? raw.active_remote_peer : null,
    echoesSuppressed: Number(raw.echoes_suppressed ?? prev.echoesSuppressed) || 0,
    pullsCompleted: Number(raw.pulls_completed ?? prev.pullsCompleted) || 0,
    broadcastsSent: Number(raw.broadcasts_sent ?? prev.broadcastsSent) || 0,
    hausUrl: typeof raw.haus_url === 'string' ? raw.haus_url : null,
  };
}

/**
 * Connects the live Rust ecosystem daemons (`yuzu-continuityd`, `yuzu-msgd`, `yuzu-apple-authd`)
 * directly to:
 * 1. The YuzuOS Wayland Compositor's clipboard (event-driven local copy + lazy pull-on-paste)
 * 2. The YuzuOS Control Center & Notification Daemon Focus engine
 * 3. Native Liquid Glass incoming Messages notifications with inline Quick Reply & Mark as Read
 */
export function openLinuxContinuityBridge(options: {
  readonly supervisor: EcosystemSupervisor;
  readonly compositor: Compositor;
  readonly notices?: Notices | null;
  readonly openMessages: (chatGuid?: string) => void;
  readonly report: (message: string) => void;
}): {
  readonly focus: FocusPort;
  readonly continuity: ContinuityPort;
  readonly stop: () => void;
} {
  const { supervisor, compositor, notices, openMessages, report } = options;
  const focusVal = createValue<FocusState>(INITIAL_FOCUS_STATE);
  const contVal = createValue<ContinuityState>(INITIAL_CONTINUITY_STATE);
  const stops: (() => void)[] = [];

  const refresh = async (): Promise<void> => {
    const [health, focusRes, clipRes, idRes, authIdRes] = await Promise.allSettled([
      supervisor.health(),
      supervisor.continuityd.call<Record<string, unknown>>('focus.status'),
      supervisor.continuityd.call<Record<string, unknown>>('clipboard.status'),
      supervisor.continuityd.call<Record<string, unknown>>('identity.status'),
      supervisor.appleAuthd.call<Record<string, unknown>>('identity.status'),
    ]);

    if (focusRes.status === 'fulfilled') {
      focusVal.set((prev) => mapFocus(focusRes.value, prev));
    }

    contVal.set((prev) => {
      const clipboard =
        clipRes.status === 'fulfilled'
          ? mapClipboard(clipRes.value, prev.clipboard)
          : prev.clipboard;
      const cid = idRes.status === 'fulfilled' ? idRes.value : {};
      const aid = authIdRes.status === 'fulfilled' ? authIdRes.value : {};
      const h = health.status === 'fulfilled' ? health.value : prev.health;
      return {
        clipboard,
        health: h,
        identity: {
          dataDir: String(cid.data_dir ?? aid.data_dir ?? prev.identity.dataDir),
          deviceId: String(cid.device_id ?? prev.identity.deviceId),
          deviceName: String(cid.device_name ?? prev.identity.deviceName),
          rapportConfigured: Boolean(cid.rapport_configured ?? aid.has_rapport_identity),
          importedFromMac: Boolean(cid.imported_from_mac ?? aid.has_rapport_identity),
          hasCertificate: Boolean(cid.has_certificate ?? aid.has_certificate),
          hasKey: Boolean(cid.has_key ?? aid.has_key),
          hasHardwareValidation: Boolean(
            aid.has_hardware_validation ?? prev.identity.hasHardwareValidation,
          ),
          offlineKeyCount: Number(aid.offline_key_count ?? prev.identity.offlineKeyCount) || 0,
          peerCount: Number(cid.peer_count ?? prev.identity.peerCount) || 0,
          irkPrefix: String(cid.irk_prefix ?? prev.identity.irkPrefix),
        },
      };
    });
  };

  // Slice 3 (Direction B): Local Wayland copy -> `yuzu-continuityd` BLE Handoff + Rapport server
  let lastSeq = 0;
  const watchLocalClipboard = (): void => {
    const snap = compositor.state().clipboard;
    if (!snap || snap.sequence === lastSeq) return;
    lastSeq = snap.sequence;
    if (snap.remote) return; // Strictly ignore remote-origin offers to avoid echo loops.
    void supervisor.continuityd
      .call('clipboard.local_changed', {
        ...(snap.text !== undefined ? { text: snap.text } : {}),
        ...(snap.imagePngBase64 ? { image_png_base64: snap.imagePngBase64 } : {}),
      })
      .then(() => void refresh())
      .catch((err) => report(`Shared Clipboard sync: ${String(err)}`));
  };
  stops.push(compositor.subscribe(watchLocalClipboard));

  // Slice 3 (Direction A): Compositor lazy pull-on-paste (`wl_data_offer.receive`) -> Rapport pull
  if (compositor.clipboardPulls) {
    stops.push(
      compositor.clipboardPulls((req) => {
        void supervisor.continuityd
          .call<{ readonly bytes_base64?: string }>('clipboard.pull_remote', {
            offer_id: req.offerId,
            mime: req.mime,
          })
          .then((res) => {
            compositor.resolveRemoteClipboard?.(req.requestId, res.bytes_base64);
            void refresh();
          })
          .catch((err) => {
            report(`Shared Clipboard pull failed: ${String(err)}`);
            compositor.resolveRemoteClipboard?.(req.requestId);
          });
      }),
    );
  }

  // Subscribe to live `yuzu-continuityd` push stream (BLE remote offers + Focus webhook updates)
  stops.push(
    supervisor.continuityd.subscribe((ev) => {
      if (ev.event === 'clipboard.remote_offer') {
        const offerId = String(ev.offer_id ?? '');
        const peerId = String(ev.peer_id ?? '');
        const mimeTypes = Array.isArray(ev.mime_types)
          ? ev.mime_types.map(String)
          : ['text/plain;charset=utf-8'];
        if (offerId && peerId) {
          compositor.offerRemoteClipboard?.({ offerId, peerId, mimeTypes });
          void refresh();
        }
      } else if (
        ev.event === 'focus.changed' &&
        typeof ev.state === 'object' &&
        ev.state !== null
      ) {
        focusVal.set((prev) => mapFocus(ev.state as Record<string, unknown>, prev));
      } else if (ev.event === 'statuskit.updated' && typeof ev.handle === 'string') {
        const handle = ev.handle;
        const silenced = Boolean(ev.silenced);
        focusVal.set((prev) => ({
          ...prev,
          contactSilenced: { ...prev.contactSilenced, [handle]: silenced },
        }));
      }
    }),
  );

  // Slice 5: Live `yuzu-msgd` incoming messages -> Shell Notification Daemon with Quick Reply
  stops.push(
    supervisor.msgd.subscribe((ev) => {
      if (ev.event !== 'message.incoming' || !notices) return;
      const msg = (ev.message ?? {}) as Record<string, unknown>;
      const chatGuid = String(msg.chat_guid ?? '');
      const sender = String(msg.sender ?? '');
      const senderName = String(msg.sender_name ?? sender) || 'Messages';
      const text = String(msg.text ?? '');
      if (!chatGuid || !text) return;
      notices.tell({
        appId: 'com.kazumigx.yuzuos.messages',
        appName: 'Messages',
        title: senderName,
        body: text,
        sender,
        quickReply: { placeholder: `Reply to ${senderName}…`, submitLabel: 'Send' },
        actions: [{ id: 'mark-read', label: 'Mark as Read' }],
        onReply: (replyText) => {
          void supervisor.msgd
            .call('messages.send', { chat_guid: chatGuid, text: replyText })
            .catch((err) => report(`Quick Reply failed: ${String(err)}`));
        },
        open: (action) => {
          if (action === 'mark-read') {
            void supervisor.msgd
              .call('chats.mark_read', { chat_guid: chatGuid })
              .catch(() => undefined);
          } else {
            openMessages(chatGuid);
          }
        },
      });
    }),
  );

  const focus: FocusPort = {
    state: focusVal.state,
    subscribe: focusVal.subscribe,
    setMode: (mode: FocusModeId, active?: boolean, origin: FocusOrigin = 'yuzu') => {
      const nextActive = active ?? mode !== 'off';
      focusVal.set((prev) => ({
        ...prev,
        modeId: nextActive ? (mode === 'off' ? 'dnd' : mode) : 'off',
        active: nextActive,
        origin,
        updatedAtMs: Date.now(),
      }));
      void supervisor.continuityd
        .call<{ readonly state?: Record<string, unknown> }>('focus.set', {
          mode,
          active: nextActive,
          origin,
        })
        .then((res) => {
          if (res.state) focusVal.set((prev) => mapFocus(res.state!, prev));
        })
        .catch((err) => report(`Focus update: ${String(err)}`));
    },
    configure: (patch: FocusConfigPatch) => {
      void supervisor.continuityd
        .call<Record<string, unknown>>('focus.configure', {
          ...(patch.shareStatus !== undefined ? { share_status: patch.shareStatus } : {}),
          ...(patch.allowedApps !== undefined ? { allowed_apps: patch.allowedApps } : {}),
          ...(patch.allowedContacts !== undefined
            ? { allowed_contacts: patch.allowedContacts }
            : {}),
          ...(patch.outboundTrigger !== undefined
            ? { outbound_trigger: patch.outboundTrigger }
            : {}),
          ...(patch.btDeviceAddress !== undefined
            ? { bt_device_address: patch.btDeviceAddress }
            : {}),
          ...(patch.smtp !== undefined ? { smtp: patch.smtp } : {}),
          ...(patch.hausUrl !== undefined ? { haus_url: patch.hausUrl } : {}),
          ...(patch.rotateToken ? { rotate_token: true } : {}),
        })
        .then((next) => focusVal.set((prev) => mapFocus(next, prev)))
        .catch((err) => report(`Focus config: ${String(err)}`));
    },
    shouldAllowNotification: (appId, sender, critical) =>
      evaluateFocusFilter(focusVal.state(), appId, sender, critical),
  };

  const continuity: ContinuityPort = {
    state: contVal.state,
    subscribe: contVal.subscribe,
    appleAuth: supervisor.appleAuthd,
    setClipboardEnabled: (enabled) => {
      void supervisor.continuityd
        .call<Record<string, unknown>>('clipboard.set_enabled', { enabled })
        .then((next) =>
          contVal.set((prev) => ({ ...prev, clipboard: mapClipboard(next, prev.clipboard) })),
        )
        .catch((err) => report(`Shared Clipboard toggle: ${String(err)}`));
    },
    importRapport: async (rapportJson, certificatePem, keyPem) => {
      await supervisor.continuityd.call('identity.import_rapport', {
        rapport_json: rapportJson,
        ...(certificatePem ? { certificate_pem: certificatePem } : {}),
        ...(keyPem ? { key_pem: keyPem } : {}),
      });
      await supervisor.appleAuthd
        .call('identity.import_rapport', {
          rapport_json: rapportJson,
          ...(certificatePem ? { certificate_pem: certificatePem } : {}),
          ...(keyPem ? { key_pem: keyPem } : {}),
        })
        .catch(() => undefined);
      await refresh();
    },
    importHardwareValidation: async (code) => {
      await supervisor.msgd.call('pair.hardware', { code });
      await supervisor.appleAuthd.call('identity.import_hardware', { code }).catch(() => undefined);
      await refresh();
    },
    importOfflineKey: async (entry) => {
      await supervisor.appleAuthd.call('locator.import_key', {
        id: entry.id,
        name: entry.name,
        form: entry.form,
        private_key_b64: entry.privateKeyB64,
      });
      await refresh();
    },
    refresh,
  };

  void refresh();
  const poll = setInterval(() => void refresh(), 20_000);
  if (typeof poll.unref === 'function') poll.unref();
  stops.push(() => clearInterval(poll));

  return {
    focus,
    continuity,
    stop: () => stops.forEach((s) => s()),
  };
}
