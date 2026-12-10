import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_VIEWPORT, Theme, createDefaultShaderRegistry } from '@kazumigx/ir';
import type { HostMediaComposer, RenderContext } from '@kazumigx/host';
import { DOM_HOST_ADAPTER } from '../src/index.js';

const ctx: RenderContext = {
  theme: Theme.default.forAppearance('dark'),
  viewport: DEFAULT_VIEWPORT,
  shaderRegistry: createDefaultShaderRegistry(),
};

const composer: HostMediaComposer = ({ picture, ambient, ambilight }) => (
  <section data-composed={ambilight ? 'ambilight' : 'plain'}>
    {picture('cover')}
    {ambient}
  </section>
);

describe('DOM video composition', () => {
  it('delegates composed video to the injected composer', () => {
    const html = renderToStaticMarkup(
      DOM_HOST_ADAPTER.renderVideo({ src: 'data:,', ambilight: true, composer }, ctx),
    );
    expect(html).toMatch(/^<section data-composed="ambilight"><video[^>]*object-fit:cover/);
    expect(html).toContain('<canvas');
  });

  it('renders the bare picture when no composer is supplied', () => {
    const html = renderToStaticMarkup(
      DOM_HOST_ADAPTER.renderVideo({ src: 'data:,', ambilight: true }, ctx),
    );
    expect(html).toMatch(/^<video/);
    expect(html).not.toContain('<canvas');
    expect(html).toContain('object-fit:contain');
  });
});
