/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { useEffect, useState } from 'react';
import {
  Button,
  HausProgressBar,
  HausToastQueue,
  HausToastRegion,
  HausUpdateCard,
  Progress,
  Row,
  Spinner,
  Stack,
} from '@kgx/ui';
import type { Category } from './types.js';

function ToastDemo() {
  const [queue] = useState(() => new HausToastQueue());
  useEffect(() => () => queue.destroy(), [queue]);
  return (
    <>
      <Row gapPx={8}>
        <Button variant="plain" onClick={() => queue.add('Saved')}>
          Show toast
        </Button>
        <Button variant="plain" destructive onClick={() => queue.add('Failed to save', 'danger')}>
          Show error
        </Button>
      </Row>
      <HausToastRegion queue={queue} aria-label="Notifications" />
    </>
  );
}

export const feedback: Category = {
  id: 'feedback',
  title: 'Feedback',
  specimens: [
    {
      name: 'Progress',
      contract: 'progress',
      render: () => <Progress value={60} aria-label="Upload" />,
    },
    {
      name: 'ProgressBar',
      contract: 'progress',
      render: () => (
        <Stack gapPx={8}>
          <HausProgressBar value={35} label="Accent" />
          <HausProgressBar value={70} tone="success" label="Success" />
          <HausProgressBar indeterminate tone="warning" label="Indeterminate" />
        </Stack>
      ),
    },
    {
      name: 'Spinner',
      render: () => (
        <Row gapPx={12}>
          <Spinner size={16} aria-label="Loading" />
          <Spinner size={24} aria-label="Loading" />
          <Spinner size={32} label="Loading…" />
        </Row>
      ),
    },
    { name: 'Toast', render: () => <ToastDemo /> },
    {
      name: 'UpdateCard',
      wide: true,
      render: () => (
        <HausUpdateCard
          title="KazumiGX"
          installedVersion="0.11.0"
          latestVersion="0.12.0"
          updateAvailable
          releaseSummary="Text shadows, side borders and pulsing focus."
          canInstall
          canSkip
        />
      ),
    },
  ],
};
