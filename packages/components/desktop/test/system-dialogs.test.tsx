/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import { AlertDialog, Button, KgxUiProvider, TextInput } from '@kgx/ui';
import { createSystemDialogs, Desktop } from '../src/index.js';
import { createMockSystem } from '../src/mocks/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function firePointer(
  target: EventTarget,
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  clientX: number,
  clientY: number,
  init: PointerEventInit = {},
): void {
  const PointerCtor = typeof PointerEvent === 'function' ? PointerEvent : MouseEvent;
  act(() => {
    target.dispatchEvent(
      new PointerCtor(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        buttons: type === 'pointerup' ? 0 : 1,
        clientX,
        clientY,
        pointerId: 1,
        pointerType: 'mouse',
        ...init,
      }),
    );
  });
}

function UnlockWindowContent() {
  const [password, setPassword] = React.useState('');
  const [open, setOpen] = React.useState(true);
  return (
    <AlertDialog
      id="unlock-backup"
      open={open}
      onOpenChange={setOpen}
      title="Unlock “Backup”"
      description="What is on this disk is locked with a password."
      actions={
        <>
          <Button variant="secondary" onPress={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onPress={() => setOpen(false)}>Unlock</Button>
        </>
      }
    >
      <TextInput
        ariaLabel="Password"
        placeholder="Password"
        inputType="password"
        value={password}
        onChange={setPassword}
      />
    </AlertDialog>
  );
}

describe('System floating vibrancy dialogs', () => {
  it('breaks AlertDialog out of calling app windows, uses vibrancy, and drags freely without hijacking inputs', async () => {
    const system = createMockSystem({
      startMs: 0,
      content: () => <UnlockWindowContent />,
    });
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    cleanup.push(() => act(() => root.unmount()));

    await act(async () => {
      root.render(
        <KgxUiProvider design={mizu} mode="dark">
          <Desktop
            ports={system.ports}
            screens={[{ id: 'main', scale: 1, frame: { x: 0, y: 0, width: 1280, height: 800 } }]}
          />
        </KgxUiProvider>,
      );
    });

    act(() => {
      system.compositor.open({ appId: 'files', title: 'Files', width: 420, height: 300 });
    });

    const desktopWindow = document.querySelector('[data-kgx-kind="desktop-window"]');
    const systemLayer = document.querySelector('[data-kgx-kind="system-dialog-layer"]');
    const dialog = document.getElementById('unlock-backup') as HTMLElement | null;
    expect(desktopWindow).toBeTruthy();
    expect(systemLayer).toBeTruthy();
    expect(dialog).toBeTruthy();

    // Escaped calling app window onto the top-level desktop system dialog layer.
    expect(desktopWindow?.contains(dialog)).toBe(false);
    expect(systemLayer?.contains(dialog)).toBe(true);

    // Uses frosted vibrancy backdrop instead of Liquid Glass shader.
    const backdropFilter = dialog?.style.backdropFilter ?? '';
    expect(backdropFilter).toContain('blur(34px)');
    expect(backdropFilter).toContain('saturate(135%)');
    expect(dialog?.getAttribute('data-kgx-shader')).toBeNull();

    // Dragging on the non-interactive title moves the floating dialog freely across the screen.
    const frame = document.querySelector('[data-kgx-kind="floating-dialog-frame"]') as HTMLElement;
    const title = document.getElementById('unlock-backup-title') as HTMLElement;
    expect(frame).toBeTruthy();
    expect(title).toBeTruthy();

    firePointer(title, 'pointerdown', 640, 400);
    firePointer(window, 'pointermove', 860, 260);
    firePointer(window, 'pointerup', 860, 260);
    expect(frame.style.transform).toContain('translate3d(220px, -140px, 0)');

    // Pointer interaction on an input inside the dialog must NOT move the dialog.
    const input = document.querySelector('input[aria-label="Password"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    firePointer(input, 'pointerdown', 860, 300);
    firePointer(window, 'pointermove', 940, 340);
    firePointer(window, 'pointerup', 940, 340);
    expect(frame.style.transform).toContain('translate3d(220px, -140px, 0)');

    // Updating state inside the dialog preserves its dragged position on screen.
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, 's3cr3t');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(input.value).toBe('s3cr3t');
    expect(frame.style.transform).toContain('translate3d(220px, -140px, 0)');
  });

  it('presents imperative systemDialogs requests and resolves chosen action + field values', async () => {
    const systemDialogs = createSystemDialogs();
    const system = createMockSystem({
      startMs: 0,
      content: () => null,
      systemDialogs,
    });
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    cleanup.push(() => act(() => root.unmount()));

    await act(async () => {
      root.render(
        <KgxUiProvider design={mizu} mode="dark">
          <Desktop
            ports={system.ports}
            screens={[{ id: 'main', scale: 1, frame: { x: 0, y: 0, width: 1280, height: 800 } }]}
          />
        </KgxUiProvider>,
      );
    });

    let settled: { action: string | null; values: Readonly<Record<string, string>> } | undefined;
    let promise!: Promise<{ action: string | null; values: Readonly<Record<string, string>> }>;
    act(() => {
      promise = systemDialogs.present({
        appId: 'org.yuzuos.Files',
        title: 'Unlock “Archive”',
        description: 'Enter the disk passphrase.',
        fields: [{ id: 'password', label: 'Password', placeholder: 'Password', kind: 'password' }],
        actions: [
          { id: 'cancel', label: 'Cancel', variant: 'secondary' },
          { id: 'unlock', label: 'Unlock', variant: 'primary' },
        ],
      });
      void promise.then((res) => {
        settled = res;
      });
    });

    const systemLayer = document.querySelector('[data-kgx-kind="system-dialog-layer"]');
    expect(systemLayer?.textContent).toContain('Unlock “Archive”');

    const input = document.querySelector('input[aria-label="Password"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, 'open-sesame');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const unlockBtn = [...document.querySelectorAll('button')].find(
      (el) => el.textContent?.trim() === 'Unlock',
    );
    expect(unlockBtn).toBeTruthy();
    await act(async () => {
      unlockBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await act(async () => {
      await promise;
    });

    expect(settled).toEqual({
      action: 'unlock',
      values: { password: 'open-sesame' },
    });
    expect(document.querySelector('[data-kgx-kind="system-dialog-layer"]')).toBeNull();
  });
});
