/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct, px } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { Box, Row, Text, WindowControls, WINDOW_LIGHTS_INSET } from '@kgx/ui';
import { BARE } from '../../files.js';
import type { ProgramWindow } from '../../host.js';
import { useWindowKeys } from '../../keys.js';
import { column, HEADER } from '../../tools.js';

/** A small window beside the main one: its name between the buttons, and one thing in it. */
export function PartFrame({
  window,
  title,
  onKey,
  children,
}: {
  readonly window: ProgramWindow;
  readonly title: string;
  readonly onKey?: (event: HostKeyEvent) => void;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const ground = useWindowKeys(window);
  return (
    <Box
      boxRef={ground}
      tabIndex={0}
      onKeyDown={onKey}
      style={{
        ...BARE,
        layout: {
          ...column.layout,
          position: 'relative',
          width: pct(100),
          height: pct(100),
          overflow: 'hidden',
        },
      }}
    >
      <Row
        align="center"
        style={{
          layout: {
            width: pct(100),
            height: px(HEADER),
            flexShrink: 0,
            padding: insets(0, 14, 0, window.controls ? WINDOW_LIGHTS_INSET : 14),
          },
        }}
      >
        <Box style={{ layout: { width: px(70), flexShrink: 0 } }}>
          {window.controls && <WindowControls {...window.controls} />}
        </Box>
        <Text
          size={13}
          weight={600}
          style={{
            layout: { flexGrow: 1, minWidth: px(0) },
            typography: { truncate: true, align: 'center' },
          }}
        >
          {title}
        </Text>
        <Box style={{ layout: { width: px(70), flexShrink: 1 } }} />
      </Row>
      {children}
    </Box>
  );
}
