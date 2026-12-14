/* SPDX-License-Identifier: Apache-2.0. */
// @vitest-environment happy-dom
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Calendar, Search } from 'lucide-react';
import { buildKgxSvgSource } from '@kgx/host';
import {
  Alert,
  Checkbox,
  CloseButton,
  createIconifyProvider,
  extendIconProvider,
  extractIconifyGeometry,
  extractLucideGeometry,
  ICON_PACK_OPTIONS,
  KgxIcon,
  KgxIconProvider,
  KgxUiProvider,
  materialSymbolsIconProvider,
  SearchField,
} from '../../src/index.js';

describe('Pluggable IconProvider system', () => {
  it('renders every built-in icon pack cleanly with zero empty SVGs', () => {
    expect(ICON_PACK_OPTIONS.length).toBeGreaterThanOrEqual(22);
    for (const pack of ICON_PACK_OPTIONS) {
      const markup = renderToStaticMarkup(
        <KgxUiProvider mode="dark" iconPack={pack.id}>
          <div>
            <KgxIcon name="check" size={16} />
            <KgxIcon name="close" size={16} />
            <KgxIcon name="search" size={16} />
            <KgxIcon name="calendar" size={16} />
            <KgxIcon name="sparkles" size={16} />
            <KgxIcon name="warning" size={16} />
          </div>
        </KgxUiProvider>,
      );
      expect(markup).toContain('<svg');
      expect(markup).toContain('<path');
    }
  });

  it('switches component icons dynamically between Lucide, Material Symbols, Fluent, and custom overrides', () => {
    const custom = extendIconProvider(
      materialSymbolsIconProvider,
      {
        check: {
          width: 24,
          height: 24,
          body: '<path fill="currentColor" d="M2 12L9 19L22 5"/>',
        },
      },
      { id: 'brand-icons', label: 'Brand Icons' },
    );

    const extra = createIconifyProvider({
      id: 'acme',
      label: 'Acme Pack',
      icons: {
        close: {
          width: 24,
          height: 24,
          body: '<path stroke="currentColor" fill="none" d="M4 4L20 20"/>',
        },
      },
    });

    const msMarkup = renderToStaticMarkup(
      <KgxUiProvider mode="light" iconPack="material-symbols">
        <div>
          <Checkbox checked onChange={() => {}} aria-label="Accept" />
          <SearchField defaultValue="" aria-label="Find" />
          <Alert status="warning">Check status</Alert>
        </div>
      </KgxUiProvider>,
    );
    const fluentMarkup = renderToStaticMarkup(
      <KgxUiProvider mode="light" iconPack="fluent">
        <div>
          <Checkbox checked onChange={() => {}} aria-label="Accept" />
          <SearchField defaultValue="" aria-label="Find" />
          <Alert status="warning">Check status</Alert>
        </div>
      </KgxUiProvider>,
    );
    const overrideMarkup = renderToStaticMarkup(
      <KgxUiProvider mode="light" iconPack={custom}>
        <KgxIconProvider iconPack={custom}>
          <Checkbox checked onChange={() => {}} aria-label="Override" />
        </KgxIconProvider>
      </KgxUiProvider>,
    );
    const extraMarkup = renderToStaticMarkup(
      <KgxUiProvider mode="light" iconPack={extra}>
        <CloseButton />
      </KgxUiProvider>,
    );

    expect(msMarkup).not.toEqual(fluentMarkup);
    expect(overrideMarkup).toContain('M2 12L9 19L22 5');
    expect(extraMarkup).toContain('M4 4L20 20');
  });

  it('keeps stroked Lucide circles/rects unfilled and preserves fill-rule="evenodd" in native/WASM SVG output', () => {
    const searchGeom = extractLucideGeometry(Search);
    const searchSvg = buildKgxSvgSource({
      viewWidth: searchGeom.viewWidth,
      viewHeight: searchGeom.viewHeight,
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.85,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      paths: searchGeom.paths,
      circles: searchGeom.circles,
    });
    expect(searchSvg).toContain('<circle cx="11" cy="11" r="8" fill="none" stroke="#000"');

    const calGeom = extractLucideGeometry(Calendar);
    const calSvg = buildKgxSvgSource({
      viewWidth: calGeom.viewWidth,
      viewHeight: calGeom.viewHeight,
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.85,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      paths: calGeom.paths,
      rects: calGeom.rects,
    });
    expect(calSvg).toContain(
      '<rect x="3" y="3" width="18" height="18" rx="2" fill="none" stroke="#000"',
    );

    const evenoddGeom = extractIconifyGeometry({
      width: 24,
      height: 24,
      body: '<g fill="currentColor" fill-rule="evenodd" clip-rule="evenodd"><path d="M12 2a10 10 0 1 0 0 20Z"/><rect width="24" height="24" fill="none"/></g>',
    });
    expect(evenoddGeom.rects).toHaveLength(0);
    const evenoddSvg = buildKgxSvgSource({
      viewWidth: evenoddGeom.viewWidth,
      viewHeight: evenoddGeom.viewHeight,
      fill: 'none',
      stroke: 'none',
      paths: evenoddGeom.paths,
      rects: evenoddGeom.rects,
    });
    expect(evenoddSvg).toContain('fill="#000"');
    expect(evenoddSvg).toContain('fill-rule="evenodd"');
    expect(evenoddSvg).toContain('stroke="none"');
  });
});
