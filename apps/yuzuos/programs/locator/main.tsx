/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  AppleBridgeProvider,
  GoogleBridgeProvider,
  LocatorApp,
  LocatorSession,
  YuzuFinddProvider,
} from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { createLinuxFinddRpc } from '../../src/services/locator/findd.js';

const report = (message: string): void => console.error(`Locator: ${message}`);

export default defineProgram({
  start: () => {
    const rpc = createLinuxFinddRpc(report);
    const session = new LocatorSession({
      providers: [
        new YuzuFinddProvider(rpc),
        new AppleBridgeProvider(rpc),
        new GoogleBridgeProvider(rpc),
      ],
    });
    return {
      render: (window) => <LocatorApp window={window} session={session} />,
      stop: () => session.dispose(),
    };
  },
});
