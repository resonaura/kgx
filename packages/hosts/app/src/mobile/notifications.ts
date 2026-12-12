/* SPDX-License-Identifier: Apache-2.0. */
import type { PlatformInfo } from '../platform.js';
import type {
  AppNotification,
  NotificationResponse,
  NotificationService,
} from '../port/services.js';
import { unavailableNotifications } from '../port/unavailable.js';
import type { MobileNotifications, MobilePermission, MobileNoticeResponse } from './notice.js';
import { notificationId } from './identity.js';
import { serialQueue } from './queue.js';

export function mobileNotifications(
  candidate: MobileNotifications | undefined,
  appId: string,
  appName: string,
  platform: PlatformInfo,
  live: () => void,
): { service: NotificationService; dispose(): void } {
  const apiLevel = Number(platform.version);
  const needsChannel = platform.os === 'android' && (!Number.isInteger(apiLevel) || apiLevel >= 26);
  const listeners = new Set<(response: NotificationResponse) => void>();
  const pending = new Map<string, object>();
  const serial = serialQueue();
  let subscription: { remove(): void } | undefined;
  const dispose = () => {
    pending.clear();
    subscription?.remove();
    subscription = undefined;
    listeners.clear();
  };
  if (
    !candidate ||
    [
      'getPermissionsAsync',
      'requestPermissionsAsync',
      'scheduleNotificationAsync',
      'cancelScheduledNotificationAsync',
      'dismissNotificationAsync',
      'addNotificationResponseReceivedListener',
    ].some((key) => typeof Reflect.get(candidate, key) !== 'function') ||
    typeof candidate.DEFAULT_ACTION_IDENTIFIER !== 'string' ||
    (needsChannel &&
      (typeof candidate.setNotificationChannelAsync !== 'function' ||
        typeof candidate.AndroidImportance?.DEFAULT !== 'number'))
  )
    return {
      service: unavailableNotifications(platform, 'pass the complete expo-notifications module'),
      dispose,
    };
  const api = candidate;
  const channelId = notificationId(appId, 'channel');
  const createChannel = api.setNotificationChannelAsync;
  const importance = api.AndroidImportance?.DEFAULT;
  let channel: Promise<void> | undefined;
  let requesting: Promise<MobilePermission> | undefined;
  const allowed = (permission: MobilePermission) =>
    permission.granted ||
    (platform.os === 'ios' &&
      permission.ios !== undefined &&
      (permission.ios.status === api.IosAuthorizationStatus?.PROVISIONAL ||
        permission.ios.status === api.IosAuthorizationStatus?.EPHEMERAL));
  async function permission() {
    if (needsChannel && !channel) {
      if (!createChannel || importance === undefined)
        throw new Error('Android notification channel APIs are unavailable.');
      channel = (async () => {
        const created = await createChannel.call(api, channelId, {
          name: appName,
          importance,
        });
        if (!created) throw new Error('Android notification channel was not created.');
      })();
    }
    const preparing = channel;
    try {
      await preparing;
    } catch (error) {
      if (channel === preparing) channel = undefined;
      throw error;
    }
    live();
    let value = await api.getPermissionsAsync();
    live();
    if (!allowed(value) && value.canAskAgain) {
      const request = requesting ?? api.requestPermissionsAsync();
      requesting = request;
      try {
        value = await request;
      } finally {
        if (requesting === request) requesting = undefined;
      }
    }
    if (!allowed(value)) {
      const error = new Error('Notification permission is not granted.');
      error.name = 'NotAllowedError';
      throw error;
    }
  }
  const close = async (tag: string) => {
    const id = notificationId(appId, tag);
    const results = await Promise.allSettled([
      api.cancelScheduledNotificationAsync(id),
      api.dismissNotificationAsync(id),
    ]);
    const failures: unknown[] = [];
    for (const result of results) if (result.status === 'rejected') failures.push(result.reason);
    if (failures.length === 1) throw failures[0];
    if (failures.length)
      throw new AggregateError(failures, 'Cancelling and dismissing the notification failed.');
  };
  const response = (event: MobileNoticeResponse) => {
    const data = event.notification.request.content.data;
    if (!data || typeof data !== 'object' || Reflect.get(data, 'kgxApp') !== appId) return;
    const tag: unknown = Reflect.get(data, 'kgxTag');
    if (
      typeof tag !== 'string' ||
      event.notification.request.identifier !== notificationId(appId, tag)
    )
      return;
    for (const listener of listeners)
      listener({
        tag,
        ...(event.actionIdentifier === api.DEFAULT_ACTION_IDENTIFIER
          ? {}
          : { actionId: event.actionIdentifier }),
      });
  };
  return {
    dispose,
    service: {
      support: { supported: true },
      async notify(input) {
        live();
        if (
          !input ||
          typeof input.tag !== 'string' ||
          typeof input.title !== 'string' ||
          (input.body !== undefined && typeof input.body !== 'string') ||
          (input.actions !== undefined &&
            (!Array.isArray(input.actions) ||
              input.actions.some(
                (action) =>
                  !action || typeof action.id !== 'string' || typeof action.label !== 'string',
              )))
        )
          throw new TypeError('Invalid notification.');
        const notice: AppNotification = {
          tag: input.tag,
          title: input.title,
          body: input.body,
          actions: input.actions?.map((action) => ({ ...action })),
        };
        const token = {};
        pending.set(notice.tag, token);
        try {
          await permission();
          live();
          if (pending.get(notice.tag) !== token)
            throw new Error('Notification was superseded or dismissed.');
          await serial(notice.tag, async () => {
            live();
            if (pending.get(notice.tag) !== token)
              throw new Error('Notification was superseded or dismissed.');
            const id = notificationId(appId, notice.tag);
            let categoryIdentifier: string | undefined;
            if (notice.actions?.length && api.setNotificationCategoryAsync) {
              categoryIdentifier = id;
              await api.setNotificationCategoryAsync(
                id,
                notice.actions.map((action) => ({
                  identifier: action.id,
                  buttonTitle: action.label,
                })),
              );
              live();
            }
            if (pending.get(notice.tag) !== token)
              throw new Error('Notification was superseded or dismissed.');
            await close(notice.tag);
            live();
            if (pending.get(notice.tag) !== token)
              throw new Error('Notification was superseded or dismissed.');
            await api.scheduleNotificationAsync({
              identifier: id,
              content: {
                title: notice.title,
                body: notice.body,
                data: { kgxApp: appId, kgxTag: notice.tag },
                ...(categoryIdentifier ? { categoryIdentifier } : {}),
              },
              trigger: needsChannel ? { channelId } : null,
            });
          });
        } finally {
          if (pending.get(notice.tag) === token) pending.delete(notice.tag);
        }
      },
      async dismiss(tag) {
        live();
        pending.delete(tag);
        await serial(tag, async () => {
          live();
          await close(tag);
        });
      },
      onResponse(listener) {
        live();
        subscription ??= api.addNotificationResponseReceivedListener(response);
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
          if (!listeners.size) {
            subscription?.remove();
            subscription = undefined;
          }
        };
      },
    },
  };
}
