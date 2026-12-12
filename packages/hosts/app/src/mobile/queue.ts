/* SPDX-License-Identifier: Apache-2.0. */
/** Serialize operations per account/tag. Failures reach callers without poisoning later operations. */
export function serialQueue() {
  const pending = new Map<string, Promise<void>>();
  return <T>(key: string, run: () => Promise<T>): Promise<T> => {
    const result = (pending.get(key) ?? Promise.resolve()).then(run);
    const settled = result.then(
      () => undefined,
      () => undefined,
    );
    pending.set(key, settled);
    void settled.then(() => {
      if (pending.get(key) === settled) pending.delete(key);
    });
    return result;
  };
}
