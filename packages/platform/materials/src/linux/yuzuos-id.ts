/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

/**
 * GNOME Shell extension id of YuzuOS, whose D-Bus services supply window blur and traffic-light
 * artwork. A live binding: the Linux modules read it at call time, so `configureYuzuOS` applies
 * everywhere. The default is the published extension's id.
 */
export let YUZUOS_UUID = 'yuzuos@resonaura.local';

/** Points YuzuOS detection at a differently packaged build of the extension. */
export function configureYuzuOS(options: { readonly uuid: string }): void {
  if (!/^[\w.-]+@[\w.-]+$/.test(options.uuid)) {
    throw new Error(`Invalid GNOME Shell extension id: ${options.uuid}`);
  }
  YUZUOS_UUID = options.uuid;
}
