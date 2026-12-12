/* SPDX-License-Identifier: Apache-2.0. */
import { afterEach, expect, it, vi } from 'vitest';
import { fileDialogs, resetPlatform } from '../../src/index.js';
import { createWebAppHost } from '../../src/web/index.js';

const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const close of cleanup.splice(0)) close();
  resetPlatform();
});

function fixture(active = true) {
  const nodes = new Set<Input>();
  const inputs: Input[] = [];
  class Input extends EventTarget {
    files: File[] | null = null;
    click = vi.fn();
    remove() {
      nodes.delete(this);
    }
  }
  // DOM boundary only; the real Chromium probe exercises actual HTMLInputElement/FileList.
  const document = {
    createElement() {
      const input = new Input();
      inputs.push(input);
      return input;
    },
    body: {
      append(input: Input) {
        nodes.add(input);
      },
    },
  };
  const host = createWebAppHost({
    appId: 'dev.kgx.input',
    environment: {
      secureContext: false,
      document: document as never,
      userActivation: { isActive: active },
    },
  });
  cleanup.push(() => host.dispose());
  return { host, nodes, inputs };
}

it('imports through the standard input without File System Access or HTTPS and removes DOM nodes', async () => {
  const f = fixture();
  const files = fileDialogs(f.host);
  expect(files.openSupport.supported).toBe(true);
  expect(files.saveSupport.supported).toBe(false);
  const selected = files.open({ multiple: true });
  const input = f.inputs[0];
  expect(f.nodes.size).toBe(1);
  expect(input?.click).toHaveBeenCalledOnce();
  if (!input) throw new Error('input missing');
  input.files = [new File([new Uint8Array([0, 255])], 'chosen.bin')];
  input.dispatchEvent(new Event('change'));
  expect(await selected).toEqual([{ name: 'chosen.bin', bytes: new Uint8Array([0, 255]) }]);
  expect(f.nodes.size).toBe(0);
  const cancelled = files.open();
  f.inputs[1]?.dispatchEvent(new Event('cancel'));
  expect(await cancelled).toBeNull();
  expect(f.nodes.size).toBe(0);
});

it('rejects missing user activation and releases a picker pending during disposal', async () => {
  const denied = fixture(false);
  await expect(fileDialogs(denied.host).open()).rejects.toMatchObject({ name: 'NotAllowedError' });
  expect(denied.inputs).toHaveLength(0);
  const f = fixture();
  const selected = fileDialogs(f.host).open();
  const rejected = expect(selected).rejects.toThrow('disposed');
  f.host.dispose();
  await rejected;
  expect(f.nodes.size).toBe(0);
});

it('rejects a second chooser without leaving a hidden, unresolved input', async () => {
  const f = fixture();
  const files = fileDialogs(f.host);
  const first = files.open();
  await expect(files.open()).rejects.toMatchObject({ name: 'InvalidStateError' });
  expect(f.inputs).toHaveLength(1);
  f.inputs[0]?.dispatchEvent(new Event('cancel'));
  expect(await first).toBeNull();
  expect(f.nodes.size).toBe(0);
});
