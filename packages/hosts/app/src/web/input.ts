/* SPDX-License-Identifier: Apache-2.0. */
/** The standard input picker keeps import available where File System Access is absent. */
export function inputFilePicker(
  document: Document,
  activation: { readonly isActive: boolean } | undefined,
  live: () => void,
) {
  const pending = new Set<() => void>();
  return {
    pick(multiple: boolean): Promise<readonly File[] | null> {
      live();
      if (pending.size)
        return Promise.reject(
          new DOMException('A file picker is already open.', 'InvalidStateError'),
        );
      if (activation && !activation.isActive)
        return Promise.reject(
          new DOMException('File selection requires a user interaction.', 'NotAllowedError'),
        );
      return new Promise((resolve, reject) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.multiple = multiple;
        input.hidden = true;
        let settled = false;
        const cleanup = () => {
          input.removeEventListener('change', changed);
          input.removeEventListener('cancel', cancelled);
          input.remove();
          pending.delete(disposed);
        };
        const finish = (files: readonly File[] | null, error?: Error) => {
          if (settled) return;
          settled = true;
          cleanup();
          if (error) reject(error);
          else resolve(files);
        };
        const changed = () => {
          const files = Array.from(input.files ?? []);
          finish(files.length ? files : null);
        };
        const cancelled = () => finish(null);
        const disposed = () => finish(null, new Error('Web file picker was disposed.'));
        input.addEventListener('change', changed);
        input.addEventListener('cancel', cancelled);
        pending.add(disposed);
        try {
          document.body.append(input);
          input.click();
        } catch (error) {
          finish(null, error instanceof Error ? error : new Error('File picker failed.'));
        }
      });
    },
    dispose() {
      for (const abort of pending) abort();
    },
  };
}
