/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { machine, type } from 'node:os';

/** Where a bundle for other systems has the host of its own, by what `uname` says here. */
export const hostPlace = (system = type(), processor = machine()): string =>
  system === 'Darwin'
    ? 'Contents/MacOS/launch'
    : `Contents/Frameworks/${system}-${processor}/yuzu-host`;

/** The bundle that this very host lies in, when it is not the one of the system. */
export const bundleAround = (host: string): string | undefined =>
  /^(.+\.app)\/Contents\/(?:MacOS|Frameworks\/[^/]+)\/[^/]+$/.exec(host)?.[1];
