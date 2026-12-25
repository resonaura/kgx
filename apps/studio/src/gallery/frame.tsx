/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { GradientMaterial, pct, px, rgba } from '@kgx/ir';
import { LayoutMenu, WindowFrame } from '@kgx/shell';
import {
  createDesktop,
  dragWindow,
  dropWindow,
  focusWindow,
  openWindow,
  resizeWindow,
  runCommand,
  zoomWindow,
  type DesktopState,
  type Rect,
  type Screen,
} from '@kgx/spaces';
import { Box, Glass, Row, Text } from '@kgx/ui';

/** A piece of a screen to put the parts of a shell on. */
export function Desk({
  height,
  children,
}: {
  readonly height: number;
  readonly children: React.ReactNode;
}) {
  return (
    <Box
      style={{
        layout: { position: 'relative', width: pct(100), height: px(height), overflow: 'hidden' },
        corners: { topLeft: 14, topRight: 14, bottomRight: 14, bottomLeft: 14, shape: 'round' },
        material: new GradientMaterial(
          [
            { offset: 0, color: rgba(24, 38, 92) },
            { offset: 0.55, color: rgba(122, 74, 158) },
            { offset: 1, color: rgba(238, 148, 110) },
          ],
          150,
        ),
      }}
    >
      {children}
    </Box>
  );
}

const nothing = (): void => undefined;

const AREA: Screen = {
  id: 'area',
  frame: { x: 0, y: 0, width: 760, height: 420 },
  insets: { top: 0, bottom: 0, left: 0, right: 0 },
  scale: 1,
};

function letter(): DesktopState {
  const desktop = createDesktop([AREA], { separate: false });
  return openWindow(desktop, { id: 1, app: 'mail', title: 'Letter', width: 420, height: 240 });
}

/** The frame says what the person does; the model of the windows says where that leads. */
export function FrameStory() {
  const [desktop, setDesktop] = React.useState(letter);
  const [preview, setPreview] = React.useState<Rect | null>(null);
  const start = React.useRef(desktop);
  const window = desktop.windows[1];
  return (
    <Desk height={AREA.frame.height}>
      {preview && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(preview.x + 6), top: px(preview.y + 6) },
              width: px(preview.width - 12),
              height: px(preview.height - 12),
            },
            pointerEvents: 'none',
          }}
        >
          <Glass paddingPx={0} radiusPx={18} style={{ layout: { height: pct(100) } }} />
        </Box>
      )}
      {window && (
        <WindowFrame
          title={window.title}
          active
          rect={window.rect}
          snapped={window.zone === 'fill'}
          onFocus={nothing}
          onDrag={({ phase, from, to, alt, free }) => {
            if (phase === 'start') start.current = desktop;
            const drag = dragWindow(start.current, 1, from, to, { anywhere: alt, plain: free });
            setPreview(phase === 'move' ? drag.preview : null);
            if (phase === 'cancel') setDesktop(start.current);
            else setDesktop(phase === 'end' ? dropWindow(start.current, drag, 1, to) : drag.state);
          }}
          onResize={({ phase, edge, dx, dy, free }) => {
            if (phase === 'start') start.current = desktop;
            if (phase === 'cancel') setDesktop(start.current);
            else if (phase === 'move') {
              setDesktop(resizeWindow(start.current, 1, edge, dx, dy, { plain: free }));
            }
          }}
          onTitleDoublePress={() => setDesktop(zoomWindow(desktop, 1))}
          onClose={nothing}
          onMinimize={nothing}
          onZoom={() => setDesktop(zoomWindow(desktop, 1))}
          zoomMenu={(close) => (
            <LayoutMenu
              disabled={window.zone === null ? ['back'] : []}
              onChoose={(layout) => {
                close();
                setDesktop(runCommand(focusWindow(desktop, 1), layout));
              }}
            />
          )}
        >
          <Box paddingPx={16}>
            <Text tone="primary">
              Drag the title to a side of the screen, or rest on the green button.
            </Text>
          </Box>
        </WindowFrame>
      )}
    </Desk>
  );
}

export function LayoutsStory() {
  const [chosen, setChosen] = React.useState('');
  return (
    <Row align="center" gapPx={16}>
      <Glass paddingPx={0} radiusPx={14}>
        <LayoutMenu onChoose={setChosen} disabled={['back']} />
      </Glass>
      <Text tone="secondary">{chosen === '' ? 'Choose a layout' : chosen}</Text>
    </Row>
  );
}
