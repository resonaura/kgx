/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { usePort, useShell } from '../view/context.js';
import { PairDialog } from './dialogs.js';

/** Shows what a device asks before it is paired, wherever the person is. */
export const BluetoothWatch = React.memo(function BluetoothWatch() {
  const { bluetooth } = useShell().ports;
  const { asking } = usePort(bluetooth);
  if (!asking || !bluetooth.more) return null;
  return (
    <PairDialog
      key={`${asking.device} ${asking.kind} ${asking.code ?? ''}`}
      question={asking}
      answer={bluetooth.more.answer}
    />
  );
});
