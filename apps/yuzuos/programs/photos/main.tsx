/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { PhotosApp, PhotosSession } from '@kgx/desktop/programs';
import { mediaBridgeOf } from '@kgx/yuzu-files';
import { defineProgram } from '@kgx/yuzu-host/program';

export default defineProgram({
  start: ({ host }) => {
    const session = new PhotosSession({
      media: mediaBridgeOf(host.fs),
      onOpenInViewer: (path) => {
        void host.registry.open('com.kazumigx.yuzuos.viewer', [path]).catch(() => undefined);
      },
    });
    return {
      render: (window) => <PhotosApp window={window} session={session} />,
    };
  },
});
