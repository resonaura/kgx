/**
 * Renderer backends that can execute an effect. The set is open: third-party renderers use their
 * own namespaced ids, so the type is a string with autocomplete for the built-in backends.
 */
export type KnownRendererBackend =
  | 'kazumigx-metal'
  | 'kazumigx-wgpu'
  | 'kazumigx-dx11'
  | 'legacy-d3d9-sm3'
  | 'legacy-d3d9-sm2'
  | 'legacy-soft'
  | 'canvas-webgpu'
  | 'canvas-webgl2'
  | 'dom-chromium'
  | 'dom-webkit'
  | 'dom-gecko'
  | 'native-core'
  | 'native-skia';

// `string & {}` keeps literal autocomplete while accepting arbitrary renderer ids.
export type RendererBackend = KnownRendererBackend | (string & {});

export const KNOWN_RENDERER_BACKENDS: readonly KnownRendererBackend[] = [
  'kazumigx-metal',
  'kazumigx-wgpu',
  'kazumigx-dx11',
  'legacy-d3d9-sm3',
  'legacy-d3d9-sm2',
  'legacy-soft',
  'canvas-webgpu',
  'canvas-webgl2',
  'dom-chromium',
  'dom-webkit',
  'dom-gecko',
  'native-core',
  'native-skia',
];

/** Runtime facts a renderer reports so effects can pick an implementation honestly. */
export interface RendererCapabilities {
  readonly backend: RendererBackend;
  /** Arbitrary WGSL `shade()` programs can be compiled (naga / wgpu). */
  readonly customWgsl: boolean;
  /** GLSL ES 3.00 programs can run (WebGL2, Skia RuntimeEffect subset). */
  readonly customGlsl: boolean;
  /** Shaders may sample the already-composited backdrop. */
  readonly backdropSampling: boolean;
  readonly reducedTransparency?: boolean;
  readonly reducedMotion?: boolean;
}
