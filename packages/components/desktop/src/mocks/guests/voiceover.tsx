/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { SpeechPort } from '../../core/speech/port.js';
import { UtilityApp, utilityMenus, UtilitySession } from '../../programs/voiceover/index.js';
import { VoiceOverStore, type VoiceOverPort } from '../../voiceover/index.js';
import type { Guest, GuestHome } from '../guests.js';
import { useProgramWindow, type Props } from '../window.js';
import { pageCues } from './cues.js';

const Utility = React.memo(function Utility({
  session,
  ...props
}: Props & { readonly session: UtilitySession }) {
  return <UtilityApp window={useProgramWindow(props)} session={session} />;
});

export function voiceoverGuest(
  { keep, dialogs, io, shell }: GuestHome,
  speech: SpeechPort | undefined,
): Guest & { readonly port: VoiceOverPort } {
  const cues = pageCues();
  const port: VoiceOverPort = {
    store: new VoiceOverStore(keep('voiceover')),
    ...(speech ? { speech } : {}),
    ...(cues ? { cues } : {}),
  };
  const session = new UtilitySession(
    port.store,
    {
      ...(speech ? { speech } : {}),
      ...(cues ? { cues } : {}),
      apps: () =>
        shell()
          ?.ports.apps.state()
          .installed.map(({ id, name }) => ({ id, name })) ?? [],
      save: async (name, text) => {
        const path = await dialogs.savePath({ defaultName: name, prompt: 'Save' });
        if (path) await io.write(path, new TextEncoder().encode(text));
        return path !== null;
      },
      open: async () => {
        const [path] =
          (await dialogs.openPaths({
            filters: [{ name: 'VoiceOver preferences', extensions: ['voprefs'] }],
          })) ?? [];
        return path === undefined ? null : new TextDecoder().decode(await io.read(path));
      },
    },
    keep('voiceover-page'),
  );
  return {
    id: 'voiceover',
    port,
    draw: (props) => <Utility {...props} session={session} />,
    menus: () => utilityMenus(session),
    open: (_, files) => {
      for (const path of files)
        void io.read(path).then(
          (bytes) => session.take(new TextDecoder().decode(bytes)),
          (error: unknown) => session.fail(error),
        );
    },
    end: () => undefined,
  };
}
