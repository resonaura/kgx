/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { useEffect, useState } from 'react';
import {
  Button,
  KgxProgressBar,
  KgxToastQueue,
  KgxToastRegion,
  KgxUpdateCard,
  Progress,
  Row,
  Spinner,
  Stack,
} from '@kgx/ui';
import type { Category } from './types.js';

function ToastDemo() {
  const [queue] = useState(() => new KgxToastQueue());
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
      <KgxToastRegion queue={queue} aria-label="Notifications" />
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
          <KgxProgressBar value={35} label="Accent" />
          <KgxProgressBar value={70} tone="success" label="Success" />
          <KgxProgressBar indeterminate tone="warning" label="Indeterminate" />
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
        <KgxUpdateCard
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
