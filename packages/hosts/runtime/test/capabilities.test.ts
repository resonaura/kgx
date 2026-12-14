/* SPDX-License-Identifier: Apache-2.0. */
import { afterEach, describe, expect, it } from 'vitest';
import { has, currentPlatform, resetPlatform, operatingSystemOf } from '@kgx/app';
import { createNativeAppHost } from '@kgx/app/native';
import { NODE_CANVAS_BACKEND } from '@kgx/renderer-canvas/node';
import { NODE_IMAGE_SAMPLER } from '@kgx/renderer-native/node';
import { catalogueBundle } from '../src/bundle/runtime.js';
import type { RuntimeMessage } from '../src/protocol.js';

afterEach(() => resetPlatform());

describe('bundle AppHost capabilities', () => {
  it('registers the injected host support rather than retaining another realm registry', async () => {
    let text = 'memory clipboard';
    const os = operatingSystemOf(process.platform);
    if (!os) throw new Error('This port test requires a desktop host');
    // A working memory clipboard port tests registration, without claiming OS clipboard access.
    const host = createNativeAppHost({
      appId: 'org.kgx.capabilities.test',
      platform: { os, engine: 'native' },
      renderer: {
        readFromClipboard: () => text,
        writeToClipboard: (value) => {
          text = value;
        },
      },
    });
    const messages: RuntimeMessage[] = [];
    resetPlatform();
    expect(has('clipboard')).toBe(false);
    const bundle = catalogueBundle(
      {
        version: 'test',
        catalogue: 'capabilities',
        components: [],
        services: [
          {
            name: 'clipboard',
            properties: [{ name: 'support' }],
            methods: [{ name: 'readText' }, { name: 'writeText' }],
            subscriptions: [],
          },
        ],
      },
      {},
    );
    const runtime = bundle.createRuntime({
      appHost: host,
      canvas: NODE_CANVAS_BACKEND,
      imageSampler: NODE_IMAGE_SAMPLER,
      send: (message) => messages.push(message),
      surfaces: () => {
        throw new Error('Capability registration must not create a window');
      },
    });
    try {
      expect(currentPlatform()).toEqual(host.platform);
      expect(has('clipboard')).toBe(true);
      expect(has('window')).toBe(false);
      expect(has('files.open')).toBe(false);
      runtime.receive({
        v: 1,
        type: 'service',
        id: 1,
        service: 'clipboard',
        member: 'writeText',
        args: ['updated'],
      });
      await runtime.whenIdle();
      runtime.receive({ v: 1, type: 'service', id: 2, service: 'clipboard', member: 'readText' });
      await runtime.whenIdle();
      expect(messages.at(-1)).toEqual({ v: 1, type: 'result', id: 2, value: 'updated' });
    } finally {
      runtime.dispose();
      await host.dispose();
    }
  });
});
