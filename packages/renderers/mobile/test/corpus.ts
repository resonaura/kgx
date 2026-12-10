/* Corpus run against both the Haus and the KazumiGX native compilers (see preservation.test.ts). */
import type * as IR from '@kazumigx/ir';
import type { HostVectorProps, RenderContext } from '@kazumigx/host';
import type { NativeIrHostAdapter } from '../src/native-host.js';
import type { NativeSceneGraphRenderer } from '../src/native-ir.js';
import type { ReactNativeRenderer } from '../src/react-native.js';

export interface NativeModules {
  readonly ir: typeof IR;
  readonly ReactNativeRenderer: new () => ReactNativeRenderer;
  readonly NativeSceneGraphRenderer: new () => NativeSceneGraphRenderer;
  readonly NativeIrHostAdapter: new () => NativeIrHostAdapter;
}

function tree(ir: typeof IR): IR.UiNode {
  const { UiNode, px, insets, corners, colorToken, rgba } = ir;
  const glass = new ir.LiquidGlassMaterial({ blurRadius: 12, rimPreset: 'none' });
  return new UiNode({
    kind: 'surface',
    id: 'root',
    style: {
      layout: { display: 'flex', direction: 'column', gap: px(8), padding: insets(16) },
      material: new ir.SolidMaterial(colorToken('canvas')),
    },
    children: [
      new UiNode({
        kind: 'text',
        props: { text: 'Hello' },
        style: { typography: { size: 15, weight: 600 } },
      }),
      new UiNode({ kind: 'heading', props: { text: 'Title', headingLevel: 2 } }),
      new UiNode({
        kind: 'button',
        props: { text: 'Go', disabled: false },
        style: {
          material: new ir.GradientMaterial([
            { offset: 0, color: rgba(255, 255, 255, 0) },
            { offset: 1, color: colorToken('accent') },
          ]),
          corners: corners(999, 'round'),
          states: { pressed: { transform: { scale: 0.96 } } },
        },
      }),
      new UiNode({
        kind: 'surface',
        style: { material: glass, corners: corners(26, 'superellipse', 1.4) },
      }),
      new UiNode({
        kind: 'box',
        style: {
          material: new ir.BackdropMaterial({ blurRadius: 22, saturation: 1.6 }),
          shadows: [{ offsetX: 0, offsetY: 8, blurRadius: 24, color: colorToken('shadow', 0.3) }],
          mask: new ir.LinearMask(
            [
              { offset: 0, alpha: 1 },
              { offset: 1, alpha: 0 },
            ],
            180,
          ),
          border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
        },
      }),
      new UiNode({ kind: 'input', props: { value: 'abc', placeholder: 'Name' } }),
      new UiNode({ kind: 'image', props: { src: 'data:,', alt: 'demo' } }),
    ],
  });
}

export function capture(m: NativeModules): unknown {
  const out: Record<string, unknown> = {};
  const shaderRegistry = m.ir.createDefaultShaderRegistry();
  const vector: HostVectorProps = {
    viewWidth: 24,
    viewHeight: 24,
    paths: [{ d: 'M4 12h16' }],
    stroke: 'currentColor',
  };
  for (const mode of ['dark', 'light'] as const) {
    const ctx: RenderContext = {
      theme: m.ir.Theme.default.forAppearance(mode),
      viewport: m.ir.DEFAULT_VIEWPORT,
      shaderRegistry,
    };
    out[`rn/${mode}`] = new m.ReactNativeRenderer().render(tree(m.ir), ctx);
    out[`scene/${mode}`] = new m.NativeSceneGraphRenderer().render(tree(m.ir), ctx);
    const host = new m.NativeIrHostAdapter();
    const style: IR.UiStyleSpec = {
      material: new m.ir.SolidMaterial(m.ir.colorToken('surface')),
      corners: m.ir.corners(14, 'superellipse', 1.4),
    };
    host.renderBox({ style, children: null }, ctx);
    host.renderText({ style, children: 'text' }, ctx);
    host.renderPressable({ style, children: 'press', ariaLabel: 'Press' }, ctx);
    host.renderTextInput({ style, value: 'v', onChange: () => undefined }, ctx);
    host.renderVector(vector, ctx);
    out[`host/${mode}`] = host.takeRecords();
  }
  return JSON.parse(JSON.stringify(out));
}
