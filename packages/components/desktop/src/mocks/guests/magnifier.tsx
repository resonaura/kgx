/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { Draw } from '../../core/reading/faces.js';
import { createTextReader } from '../../core/reading/read.js';
import type { ScreenPort } from '../../core/screen/port.js';
import type { SpeechPort } from '../../core/speech/port.js';
import { systemLocale } from '../../locale/system.js';
import type { MediaPrivacyPort } from '../../privacy/ports.js';
import { MagnifierApp, magnifierMenus, MagnifierSession } from '../../programs/magnifier/index.js';
import { folderFor } from '../dialogs.js';
import type { Guest, GuestHome } from '../guests.js';
import { createPageHost } from '../page.js';
import { useProgramWindow, type Props } from '../window.js';
import { pageOptics } from './optics.js';

const APP = 'magnifier';

const Magnifier = React.memo(function Magnifier({
  session,
  ...props
}: Props & { readonly session: MagnifierSession }) {
  return <MagnifierApp window={useProgramWindow(props)} session={session} />;
});

/** Draws signs for the reader with the faces of the computer. */
function drawer(): Draw {
  if (typeof document === 'undefined') {
    return (_sign, _font, side) => new Uint8Array(side * side);
  }
  const board = document.createElement('canvas');
  const ctx = board.getContext('2d', { willReadFrequently: true });
  return (sign, { family, weight, italic }, side, size, base) => {
    const out = new Uint8Array(side * side);
    if (!ctx) return out;
    if (board.width !== side) board.width = side;
    if (board.height !== side) board.height = side;
    ctx.clearRect(0, 0, side, side);
    ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${family}`;
    ctx.fillText(sign, Math.round(side / 5), base);
    const { data } = ctx.getImageData(0, 0, side, side);
    for (let at = 0; at < out.length; at += 1) out[at] = data[at * 4 + 3] ?? 0;
    return out;
  };
}

export function magnifierGuest(
  { keep, io, dialogs, locale, shell }: GuestHome,
  screen: ScreenPort,
  speech: SpeechPort | undefined,
): Guest {
  let privacy: MediaPrivacyPort | undefined;
  const session = new MagnifierSession(
    {
      optics: pageOptics(screen, () => privacy),
      text: createTextReader(drawer()),
      ...(speech ? { speech } : {}),
      files: {
        write: async (name, bytes) => {
          const path = `${folderFor(dialogs, 'Pictures')}/${name}`;
          await io.write(path, bytes);
          return path;
        },
        read: (path) => io.read(path).catch(() => null),
        open: (path) => shell()?.openWith('viewer', [path]),
      },
      copy: createPageHost().copy,
      language: () => systemLocale(locale()),
      now: Date.now,
    },
    keep(APP),
  );
  return {
    id: APP,
    draw: (props) => <Magnifier {...props} session={session} />,
    menus: () => magnifierMenus(session),
    start: (system) => {
      privacy = system.ports.mediaPrivacy;
      return () => session.optics.close();
    },
    end: () => undefined,
  };
}
