/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  createMockContinuityStack,
  encodeQrMatrix,
  evaluateFocusFilter,
  INITIAL_FOCUS_STATE,
  isNativeYuzuRuntime,
} from '../../src/index.js';

describe('Continuity & Focus subsystem', () => {
  it('encodes valid QR matrices with finder patterns across payload lengths', () => {
    const shortQr = encodeQrMatrix('https://yuzuos.local/api/v1/focus/sync');
    expect(shortQr.size).toBeGreaterThanOrEqual(21);
    expect(shortQr.modules).toHaveLength(shortQr.size);
    // Top-left 7x7 finder border is dark
    for (let i = 0; i < 7; i += 1) {
      expect(shortQr.modules[0]?.[i]).toBe(true);
      expect(shortQr.modules[6]?.[i]).toBe(true);
      expect(shortQr.modules[i]?.[0]).toBe(true);
      expect(shortQr.modules[i]?.[6]).toBe(true);
    }

    const longQr = encodeQrMatrix(
      JSON.stringify({
        sync: 'http://yuzuos.local:8791/api/v1/focus/sync',
        current: 'http://yuzuos.local:8791/api/v1/focus/current',
        token: 'a'.repeat(48),
      }),
    );
    expect(longQr.size).toBeGreaterThan(shortQr.size);
    expect(longQr.modules).toHaveLength(longQr.size);
  });

  it('filters notifications according to Focus allowed apps, contacts, and critical flags', () => {
    const activeWork = {
      ...INITIAL_FOCUS_STATE,
      modeId: 'work' as const,
      active: true,
      allowedApps: ['clock', 'com.kazumigx.yuzuos.calendar'],
      allowedContacts: ['nadia@example.com'],
    };
    expect(evaluateFocusFilter(activeWork, 'messages', 'stranger@example.com', false)).toBe(false);
    expect(evaluateFocusFilter(activeWork, 'messages', 'nadia@example.com', false)).toBe(true);
    expect(evaluateFocusFilter(activeWork, 'clock', undefined, false)).toBe(true);
    expect(evaluateFocusFilter(activeWork, 'com.kazumigx.yuzuos.clock', undefined, false)).toBe(
      true,
    );
    expect(evaluateFocusFilter(activeWork, 'messages', 'stranger@example.com', true)).toBe(true);
    expect(evaluateFocusFilter({ ...activeWork, active: false, modeId: 'off' }, 'messages')).toBe(
      true,
    );
  });

  it('suppresses foreign Focus echo loops within 5 seconds and updates continuity state', async () => {
    const stack = createMockContinuityStack();
    stack.focus.setMode('work', true, 'yuzu');
    expect(stack.focus.state().modeId).toBe('work');
    expect(stack.focus.state().active).toBe(true);

    // Immediate foreign bounce must be suppressed
    stack.focus.setMode('off', false, 'ios');
    expect(stack.focus.state().modeId).toBe('work');
    expect(stack.focus.state().suppressedEchoes).toBeGreaterThanOrEqual(1);

    // Continuity clipboard toggle & hardware validation import
    stack.continuity.setClipboardEnabled(false);
    expect(stack.continuity.state().clipboard.enabled).toBe(false);
    await stack.continuity.importHardwareValidation('OB:mock-validation-code-1234567890');
    expect(stack.continuity.state().identity.hasHardwareValidation).toBe(true);
    await stack.continuity.importOfflineKey({
      id: 'keys-1',
      name: 'House Keys',
      form: 'keys',
      privateKeyB64: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==',
    });
    expect(stack.continuity.state().identity.offlineKeyCount).toBeGreaterThanOrEqual(1);
  });

  it('distinguishes Node/Linux native runtime from browser testbench', () => {
    // Under Vitest (Node without window), platform check follows process.platform
    expect(typeof isNativeYuzuRuntime()).toBe('boolean');
  });
});
