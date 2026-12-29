/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { BluetoothWatch } from '../bluetooth/watch.js';
import { WifiWatch } from '../wireless/watch.js';

/** What asks the person something wherever they are. */
export const Watches = React.memo(function Watches() {
  return (
    <>
      <WifiWatch />
      <BluetoothWatch />
    </>
  );
});
