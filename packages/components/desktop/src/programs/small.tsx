/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { ClockApp, openClock } from './clock/index.js';
import { PhotosApp } from './photos/index.js';

export function Clock() {
  const [session] = React.useState(() => openClock({ load: () => null, save: () => undefined }));
  React.useEffect(() => session.start(), [session]);
  return <ClockApp window={{ width: 860, height: 620 }} session={session} />;
}

export function Photos() {
  return <PhotosApp />;
}
