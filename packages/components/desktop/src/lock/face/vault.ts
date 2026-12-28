/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export type Templates = number[][][];
interface SealedFace {
  key: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
}
async function transact<T>(task: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const pending = indexedDB.open('os.lockscreen.face.v1', 1);
    pending.onupgradeneeded = () => pending.result.createObjectStore('local');
    pending.onerror = () => reject(pending.error);
    pending.onsuccess = () => resolve(pending.result);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('local', 'readwrite');
      tx.onabort = () => reject(tx.error);
      const request = task(tx.objectStore('local'));
      tx.oncomplete = () => resolve(request.result);
    });
  } finally {
    db.close();
  }
}
export async function readFaces(): Promise<Templates> {
  const record: SealedFace | undefined = await transact((store) => store.get('templates'));
  if (!record) return [];
  const bytes = new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: record.iv }, record.key, record.data),
  );
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } finally {
    bytes.fill(0);
  }
}
export async function saveFaces(templates: Templates) {
  if (!templates.length) {
    await transact((store) => store.delete('templates'));
    return;
  }
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = new TextEncoder().encode(JSON.stringify(templates));
  try {
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes);
    await transact((store) => store.put({ key, iv, data }, 'templates'));
  } finally {
    bytes.fill(0);
  }
}
