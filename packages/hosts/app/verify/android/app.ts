/* SPDX-License-Identifier: Apache-2.0. */
import { createElement, useEffect, useState } from 'react';
import { ScrollView, Text, Appearance, Linking, Platform } from 'react-native';
import { registerRootComponent } from 'expo';
import * as Clipboard from 'expo-clipboard';
import * as SecureStore from 'expo-secure-store';
import * as FileSystem from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import * as Notifications from 'expo-notifications';
import { createMobileAppHost, type MobileAppHost } from '@kgx/app/mobile';
import { fileDialogs } from '@kgx/app';
import { appHostConformance } from '@kgx/app/testing';

// Replaced only in the disposable project's copy by the native verification runner.
const control = 'KGX_CONTROL_URL';
const token = 'KGX_CONTROL_TOKEN';
const appId = 'dev.kgx.mobile-probe';
const persistValue = 'native-persistence-probe';
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

function App() {
  const [lines, setLines] = useState(['KazumiGX native verification']);
  useEffect(() => {
    const abort = new AbortController();
    let host: MobileAppHost | undefined;
    let stopResponse: (() => void) | undefined;
    let stopAppearance: (() => void) | undefined;
    const fail = (error: unknown) => {
      if (abort.signal.aborted) return;
      setLines((lines) => [...lines, `Transport failed: ${String(error)}`]);
      console.error('KGX native verification transport failed', String(error));
      abort.abort();
    };
    async function request(path: string, data?: unknown) {
      const response = await fetch(control + path, {
        signal: abort.signal,
        method: data === undefined ? 'GET' : 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        ...(data === undefined ? {} : { body: JSON.stringify(data) }),
      });
      if (!response.ok) throw new Error(`Control HTTP ${response.status}`);
      return response;
    }
    const event = async (data: unknown) => {
      await request('/event', data);
    };
    async function initialize() {
      host = await createMobileAppHost({
        appId,
        modules: {
          Platform,
          Appearance,
          Clipboard,
          SecureStore,
          FileSystem,
          DocumentPicker,
          Notifications,
          Linking,
        },
      });
      if (abort.signal.aborted) {
        host.dispose();
        return;
      }
      stopResponse = host.notifications.onResponse((response) => {
        void event({ type: 'response', ...response }).catch(fail);
      });
      stopAppearance = host.appearance.onChange((scheme) => {
        void event({ type: 'appearance', scheme }).catch(fail);
      });
      await event({ type: 'ready', platform: host.platform });
      setLines((lines) => [...lines, 'Native host ready']);
    }
    const received = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data;
      if (data?.kgxApp === appId) void event({ type: 'delivered', tag: data.kgxTag }).catch(fail);
    });
    async function perform(op: string): Promise<unknown> {
      if (!host) throw new Error('Native host is not initialized.');
      switch (op) {
        case 'suite': {
          const checks = appHostConformance({
            create: () => host ?? Promise.reject(new Error('No host')),
          });
          const passed: string[] = [];
          const failed: string[] = [];
          for (const check of checks) {
            try {
              await check.run();
              passed.push(check.name);
            } catch (error) {
              failed.push(`${check.name}: ${String(error)}`);
            }
          }
          return { passed, failed };
        }
        case 'clipboard-canary':
          await host.clipboard.writeText('kgx-native-host-isolation');
          return { written: true };
        case 'clipboard-absent':
          return { absent: (await host.clipboard.readText()) === null };
        case 'clipboard-empty': {
          await host.clipboard.writeText('');
          const value = await host.clipboard.readText();
          return {
            empty: value === '',
            kind: value === null ? 'absent' : value === '' ? 'empty' : 'nonempty',
          };
        }
        case 'persist-write':
          await host.secureStorage.set('persist', persistValue);
          return { stored: true };
        case 'persist-read':
          return { matches: (await host.secureStorage.get('persist')) === persistValue };
        case 'persist-delete':
          return {
            deleted: await host.secureStorage.delete('persist'),
            missing: (await host.secureStorage.get('persist')) === null,
          };
        case 'appearance':
          return { scheme: await host.appearance.colorScheme() };
        case 'open': {
          const files = await fileDialogs(host).open({ multiple: true });
          return files?.map((file) => ({ name: file.name, bytes: [...file.bytes] })) ?? null;
        }
        case 'save':
          return fileDialogs(host).save(
            { title: 'Native export', defaultName: 'saved.bin' },
            new Uint8Array([0, 255, 42, 0]),
          );
        case 'notify':
          await host.notifications.notify({
            tag: 'tap',
            title: 'KazumiGX native probe',
            body: 'Verify native action',
            actions: [{ id: 'open', label: 'Open probe' }],
          });
          return { scheduled: true };
        case 'presented':
          return (await Notifications.getPresentedNotificationsAsync())
            .filter((notice) => notice.request.content.data?.kgxApp === appId)
            .map((notice) => ({
              id: notice.request.identifier,
              tag: notice.request.content.data?.kgxTag,
            }));
        case 'dismiss':
          await host.notifications.dismiss('tap');
          return { dismissed: true };
        case 'dispose':
          stopResponse?.();
          stopAppearance?.();
          host.dispose();
          received.remove();
          return { disposed: true };
        case 'after-dispose': {
          let rejected = false;
          try {
            await host.clipboard.readText();
          } catch (error) {
            rejected = error instanceof Error && error.message.includes('disposed');
          }
          return { rejected };
        }
        default:
          throw new Error('Unknown native probe operation.');
      }
    }
    async function job(value: unknown) {
      if (!value || typeof value !== 'object') throw new Error('Invalid native probe command.');
      const id: unknown = Reflect.get(value, 'id');
      const op: unknown = Reflect.get(value, 'op');
      if (typeof id !== 'number' || typeof op !== 'string')
        throw new Error('Invalid native probe command fields.');
      let result;
      try {
        result = { id, op, ok: true, value: await perform(op) };
      } catch (error) {
        result = { id, op, ok: false, error: String(error) };
      }
      await request('/result', result);
      setLines((lines) => [...lines, `${result.ok ? 'OK' : 'FAIL'} ${op}`]);
    }
    async function run() {
      await initialize();
      while (!abort.signal.aborted) {
        const response = await request('/next');
        const value: unknown = await response.json();
        if (value !== null) void job(value).catch(fail);
      }
    }
    void run().catch(fail);
    return () => {
      abort.abort();
      stopResponse?.();
      stopAppearance?.();
      received.remove();
      host?.dispose();
    };
  }, []);
  return createElement(
    ScrollView,
    { style: { padding: 24, backgroundColor: '#ffffff' } },
    createElement(Text, { style: { fontSize: 16, color: '#111111' } }, lines.join('\n')),
  );
}
registerRootComponent(App);
