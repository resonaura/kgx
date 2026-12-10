/*
 * A renderer-neutral corpus exercised against both Haus and KazumiGX implementations.
 * Everything is built from the module set passed in, so class identity checks inside each
 * implementation see their own IR classes.
 */
import type * as IR from '@kazumigx/ir';
import type { HostVectorProps, RenderContext, UiHostAdapter } from '@kazumigx/host';
import type * as ReactNS from 'react';
import type {
  compileStyleToReactCss,
  HAUS_DOM_RESET_CSS,
  resolveShaderBackdrop,
} from '../src/index.js';

export interface DomModules {
  readonly ir: typeof IR;
  readonly react: typeof ReactNS;
  readonly renderToStaticMarkup: (node: ReactNS.ReactElement) => string;
  readonly compileStyleToReactCss: typeof compileStyleToReactCss;
  readonly resolveShaderBackdrop: typeof resolveShaderBackdrop;
  readonly host: UiHostAdapter;
  readonly resetCss: typeof HAUS_DOM_RESET_CSS;
}

function styles(ir: typeof IR): Record<string, IR.UiStyleSpec> {
  const { px, pct, insets, corners, colorToken, rgba, oklch } = ir;
  return {
    layout: {
      layout: {
        display: 'flex',
        direction: 'column',
        gap: px(8),
        padding: insets(4, 12),
        width: pct(100),
        height: px(32),
        alignItems: 'center',
        justifyContent: 'between',
        overflow: 'hidden',
      },
    },
    solid: {
      material: new ir.SolidMaterial(colorToken('surface')),
      corners: corners(14, 'superellipse', 1.4),
      border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
    },
    gradient: {
      material: new ir.GradientMaterial(
        [
          { offset: 0, color: rgba(255, 255, 255, 0) },
          { offset: 1, color: oklch(0.7, 0.12, 250) },
        ],
        155,
      ),
      corners: corners(999, 'round'),
    },
    blur: {
      material: new ir.BlurMaterial({ radius: 18, quality: 'high' }, colorToken('card'), 0.8),
    },
    backdrop: {
      material: new ir.BackdropMaterial(
        {
          blurRadius: 22,
          saturation: 1.6,
          tintColor: colorToken('glassRegular'),
          tintOpacity: 0.4,
        },
        { fallbackColor: colorToken('card') },
      ),
    },
    liquid: {
      material: new ir.LiquidGlassMaterial({ blurRadius: 12, rimPreset: 'none' }),
      corners: corners(26, 'superellipse', 1.4),
    },
    typography: {
      typography: { fontFamily: 'sans', size: 13, weight: 600, color: colorToken('textSecondary') },
    },
    shadows: {
      shadows: [
        { offsetX: 0, offsetY: 8, blurRadius: 24, color: colorToken('shadow', 0.3) },
        { offsetX: 1, offsetY: 1, blurRadius: 0, color: rgba(255, 255, 255), inset: true },
      ],
    },
    states: {
      transitionMs: 160,
      states: {
        hover: { material: new ir.SolidMaterial(colorToken('surfaceHover')) },
        pressed: { transform: { scale: 0.96 } },
        focus: { border: { width: 2, style: 'solid', color: colorToken('focusRing') } },
      },
    },
    masked: {
      mask: new ir.LinearMask(
        [
          { offset: 0, alpha: 1 },
          { offset: 1, alpha: 0 },
        ],
        180,
      ),
    },
    responsive: { layout: { width: px(200) }, responsive: { md: { layout: { width: px(320) } } } },
    glassRim: { glassRim: { preset: 'pill', opacity: 0.6 } },
  };
}

function contexts(ir: typeof IR): Record<string, RenderContext> {
  const shaderRegistry = ir.createDefaultShaderRegistry();
  return Object.fromEntries(
    (['dark', 'light'] as const).map((mode) => [
      mode,
      {
        theme: ir.Theme.default.forAppearance(mode),
        viewport: ir.DEFAULT_VIEWPORT,
        shaderRegistry,
      },
    ]),
  );
}

function leaves(
  m: DomModules,
  style: IR.UiStyleSpec,
  ctx: RenderContext,
): Record<string, ReactNS.ReactElement> {
  const h = m.host;
  const noop = (): void => undefined;
  const vector: HostVectorProps = {
    viewWidth: 24,
    viewHeight: 24,
    width: 16,
    height: 16,
    stroke: 'currentColor',
    strokeWidth: 2,
    paths: [{ d: 'M4 12h16' }],
  };
  return {
    box: h.renderBox({ style, children: 'box', dataKind: 'demo' }, ctx),
    text: h.renderText({ style, children: 'text' }, ctx),
    heading: h.renderHeading({ level: 2, style, children: 'heading' }, ctx),
    pressable: h.renderPressable(
      { style, children: 'press', ariaLabel: 'Press', onPress: noop },
      ctx,
    ),
    textInput: h.renderTextInput({ style, value: 'abc', placeholder: 'Name', onChange: noop }, ctx),
    textArea: h.renderTextArea({ style, value: 'abc', onChange: noop }, ctx),
    range: h.renderRangeInput({ value: 3, min: 0, max: 10, step: 1, onChange: noop }, ctx),
    checkbox: h.renderCheckbox({ style, checked: true, onChange: noop }, ctx),
    select: h.renderSelect(
      {
        style,
        value: 'b',
        options: [
          { value: 'a', label: 'A' },
          { value: 'b', label: 'B' },
        ],
        onChange: noop,
      },
      ctx,
    ),
    image: h.renderImage({ style, src: 'data:,', alt: 'demo' }, ctx),
    video: h.renderVideo({ style, src: 'data:,', muted: true, playsInline: true }, ctx),
    link: h.renderLink({ style, href: 'https://example.invalid', children: 'link' }, ctx),
    divider: h.renderDivider({ style }, ctx),
    code: h.renderCode({ style, children: 'const a = 1;' }, ctx),
    disclosure: h.renderDisclosure({ style, summary: 'More', children: 'body' }, ctx),
    scroll: h.renderScrollView({ style, children: 'scroll' }, ctx),
    vector: h.renderVector(vector, ctx),
    form: h.renderForm({ style, onSubmit: noop, children: 'form' }, ctx),
  };
}

export function capture(m: DomModules): unknown {
  const out: Record<string, unknown> = { resetCss: m.resetCss };
  const corpus = styles(m.ir);
  for (const [mode, ctx] of Object.entries(contexts(m.ir))) {
    for (const [name, style] of Object.entries(corpus)) {
      out[`css/${mode}/${name}`] = m.compileStyleToReactCss(style, ctx);
      const material = style.material;
      const materialIR = material && 'toIR' in material ? material.toIR() : material;
      if (materialIR?.kind === 'shader') {
        out[`backdrop/${mode}/${name}`] = m.resolveShaderBackdrop(
          materialIR,
          style.corners ?? m.ir.corners(14, 'superellipse', 1.4),
          ctx,
        );
      }
    }
    for (const name of ['solid', 'states', 'typography']) {
      const style = corpus[name] ?? {};
      for (const [leaf, element] of Object.entries(leaves(m, style, ctx))) {
        out[`markup/${mode}/${name}/${leaf}`] = m.renderToStaticMarkup(element);
      }
    }
  }
  return JSON.parse(JSON.stringify(out));
}
