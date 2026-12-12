/* SPDX-License-Identifier: Apache-2.0. */
/** Reversible ASCII encoding: no Node globals, ambiguous separators or SecureStore-invalid keys. */
export function identity(value: string): string {
  let encoded = '';
  for (let index = 0; index < value.length; index++)
    encoded += value.charCodeAt(index).toString(16).padStart(4, '0');
  return encoded;
}

export function notificationId(appId: string, tag: string): string {
  return `kgx_${identity(appId)}_${identity(tag)}`;
}
