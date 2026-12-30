/* SPDX-License-Identifier: Apache-2.0. */

import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestRoot, hasNativeTestRenderer } from '@kgx/react/testing';
import { Box, Button, KgxUiProvider, Pressable, Tooltip } from '@kgx/ui';
import { SolidMaterial, colorToken, insets, px } from '@kgx/ir';
import { KGX_CONTENT_HOST } from '../../src/index.js';

const native = process.platform === 'darwin' && hasNativeTestRenderer;
const fill = (width: number, height: number) => ({
  layout: { width: px(width), height: px(height) },
  material: new SolidMaterial(colorToken('hueBlue')),
});

describe.skipIf(!native)('a press on a filled child in the engine', () => {
  let root: ReturnType<typeof createTestRoot>;
  let log: string[];
  const note = (name: string) => () => void log.push(name);
  const render = (children: React.ReactNode) =>
    root.render(
      <KgxUiProvider mode="dark" contentHost={KGX_CONTENT_HOST}>
        {children}
      </KgxUiProvider>,
    );
  const press = (x: number, y: number) => {
    root.renderer.nativeSimulateMouseDown(x, y);
    root.renderer.nativeSimulateMouseUp(x, y);
    return log.splice(0);
  };

  beforeEach(() => {
    root = createTestRoot({ width: 400, height: 300 });
    log = [];
  });
  afterEach(() => root.unmount());

  it('presses a button and the card around it once each', () => {
    render(
      <Box style={fill(200, 100)} onPress={note('card')}>
        <Pressable style={fill(100, 40)} onActivate={note('button')} />
      </Box>,
    );
    expect(press(20, 20)).toEqual(['button', 'card']);
  });

  it('tells what is held during a press, and of the second press', () => {
    render(
      <Pressable
        style={fill(100, 40)}
        onPress={({ detail, shiftKey, isTrusted }) =>
          log.push(`${detail} ${shiftKey} ${isTrusted}`)
        }
        onActivate={note('activate')}
        onDoublePress={note('double')}
      />,
    );
    expect(press(20, 20)).toEqual(['1 false true', 'activate']);
  });

  it('keeps a press that a button, a box or a disabled button stops', () => {
    render(
      <Box style={fill(200, 200)} onPress={note('card')}>
        <Pressable style={fill(100, 40)} onActivate={note('button')} stopPropagation />
        <Box style={fill(100, 40)} stopPropagation />
        <Pressable style={fill(100, 40)} onActivate={note('disabled')} disabled />
      </Box>,
    );
    expect(press(20, 20)).toEqual(['button']);
    expect(press(20, 60)).toEqual([]);
    expect(press(20, 100)).toEqual([]);
    expect(press(20, 160)).toEqual(['card']);
  });

  it('closes a backdrop by a press on itself and not on the panel in it', () => {
    render(
      <Box
        onBackdropPress={note('close')}
        style={{ ...fill(400, 300), layout: { position: 'fixed', inset: insets(0) } }}
      >
        <Box style={fill(100, 40)} />
      </Box>,
    );
    expect(press(20, 20)).toEqual([]);
    root.renderer.nativeSimulateMouseDown(20, 20);
    root.renderer.nativeSimulateMouseUp(300, 200);
    expect(log.splice(0)).toEqual([]);
    expect(press(300, 200)).toEqual(['close']);
  });

  it('shows the hint of a button that is held, though the button captures the pointer', async () => {
    render(
      <Tooltip delay={0} closeDelay={0}>
        <Tooltip.Trigger>
          <Button>Hold</Button>
        </Tooltip.Trigger>
        <Tooltip.Content>Shown</Tooltip.Content>
      </Tooltip>,
    );
    const settle = async () => {
      for (let frame = 0; frame < 4; frame++) {
        root.renderer.flush();
        root.renderer.dispatchNativeEvents();
        await new Promise((done) => setTimeout(done, 20));
      }
    };
    root.renderer.nativeSimulateMouseMove(20, 15);
    root.renderer.nativeSimulateMouseDown(20, 15);
    await settle();
    expect(root.renderer.getAllText()).toContain('Shown');
    root.renderer.nativeSimulateMouseUp(20, 15);
    root.renderer.nativeSimulateMouseMove(380, 280);
    await settle();
    expect(root.renderer.getAllText()).not.toContain('Shown');
  });

  it('keeps a button of the kit pressed while the wrapper of its motion has the pointer', () => {
    const seen: string[] = [];
    render(
      <Box
        onPointerDownEvent={() => seen.push('wrapper-down')}
        onPointerMoveEvent={() => seen.push('wrapper-move')}
        onPointerUpEvent={() => seen.push('wrapper-up')}
      >
        <Pressable
          style={fill(100, 40)}
          onPointerEnter={() => seen.push('enter')}
          onPointerLeave={() => seen.push('leave')}
        />
      </Box>,
    );
    root.renderer.nativeSimulateMouseMove(20, 20);
    root.renderer.nativeSimulateMouseDown(20, 20);
    root.renderer.nativeSimulateMouseMove(24, 20, 0);
    root.renderer.nativeSimulateMouseMove(300, 200, 0);
    expect(seen).toEqual(['enter', 'wrapper-move', 'wrapper-down', 'wrapper-move', 'wrapper-move']);
    root.renderer.nativeSimulateMouseUp(300, 200);
    root.renderer.nativeSimulateMouseMove(300, 200);
    expect(seen.slice(5)).toEqual(['wrapper-up', 'leave']);
  });
});
