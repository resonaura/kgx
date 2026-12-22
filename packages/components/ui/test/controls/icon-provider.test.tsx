/* SPDX-License-Identifier: Apache-2.0. */
// @vitest-environment happy-dom
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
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
  isIconOptionVisible,
  KgxIcon,
  KgxIconProvider,
  KgxUiProvider,
  materialSymbolsIconProvider,
  resolveIconOptions,
  resolveIconProvider,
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

  it('supports pack-specific customization options across Material Symbols, Phosphor, Heroicons, Tabler, Lucide, and stroked packs', () => {
    const renderPack = (iconPack: string, iconOptions: Record<string, string | number | boolean>) =>
      renderToStaticMarkup(
        <KgxUiProvider mode="dark" iconPack={iconPack} iconOptions={iconOptions}>
          <div>
            <KgxIcon name="folder" size={20} />
            <KgxIcon name="layout-grid" size={20} />
            <KgxIcon name="tags" size={20} />
            <KgxIcon name="star" size={20} />
          </div>
        </KgxUiProvider>,
      );

    // Material Symbols: style (rounded/outlined/sharp) x filled (false/true)
    const msRoundedOutline = renderPack('material-symbols', { style: 'rounded', filled: false });
    const msRoundedFilled = renderPack('material-symbols', { style: 'rounded', filled: true });
    const msSharpOutline = renderPack('material-symbols', { style: 'sharp', filled: false });
    const msOutlinedFilled = renderPack('material-symbols', { style: 'outlined', filled: true });
    expect(msRoundedOutline).not.toEqual(msRoundedFilled);
    expect(msRoundedOutline).not.toEqual(msSharpOutline);
    expect(msRoundedFilled).not.toEqual(msOutlinedFilled);

    // Phosphor: 6 weights including duotone opacity
    const phThin = renderPack('phosphor', { weight: 'thin' });
    const phBold = renderPack('phosphor', { weight: 'bold' });
    const phFill = renderPack('phosphor', { weight: 'fill' });
    const phDuotone = renderPack('phosphor', { weight: 'duotone' });
    expect(phThin).not.toEqual(phBold);
    expect(phBold).not.toEqual(phFill);
    expect(phDuotone).toContain('opacity');

    // Heroicons: outline (with strokeWidth), solid, mini (20px), micro (16px)
    const hiOutlineThin = renderPack('heroicons', { variant: 'outline', strokeWidth: 1.25 });
    const hiOutlineThick = renderPack('heroicons', { variant: 'outline', strokeWidth: 2.25 });
    const hiSolid = renderPack('heroicons', { variant: 'solid' });
    const hiMini = renderPack('heroicons', { variant: 'mini' });
    const hiMicro = renderPack('heroicons', { variant: 'micro' });
    expect(hiOutlineThin).toContain('stroke-width="1.25"');
    expect(hiOutlineThick).toContain('stroke-width="2.25"');
    expect(hiSolid).not.toEqual(hiOutlineThin);
    expect(hiMini).toContain('viewBox="0 0 20 20"');
    expect(hiMicro).toContain('viewBox="0 0 16 16"');

    // Tabler: outline (with strokeWidth) vs filled
    const tbOutline = renderPack('tabler', { variant: 'outline', strokeWidth: 1.25 });
    const tbFilled = renderPack('tabler', { variant: 'filled' });
    expect(tbOutline).toContain('stroke-width="1.25"');
    expect(tbFilled).not.toEqual(tbOutline);

    // Lucide: strokeWidth and absoluteStrokeWidth
    const lucideDefault = renderPack('lucide', { strokeWidth: 1.5, absoluteStrokeWidth: false });
    const lucideAbs = renderPack('lucide', { strokeWidth: 1.5, absoluteStrokeWidth: true });
    expect(lucideDefault).toContain('stroke-width="1.5"');
    expect(lucideAbs).toContain('stroke-width="1.8"');

    // Stroked extended pack (Feather): strokeWidth scaling
    const featherThick = renderPack('feather', { strokeWidth: 2.75 });
    expect(featherThick).toContain('stroke-width="2.75"');

    // Conditional visibility hides strokeWidth when Heroicons/Tabler are in filled/solid variants
    const hiProvider = resolveIconProvider('heroicons');
    const hiStrokeDesc = hiProvider.options?.find((o) => o.key === 'strokeWidth');
    expect(hiStrokeDesc).toBeDefined();
    expect(
      isIconOptionVisible(hiStrokeDesc!, resolveIconOptions(hiProvider, { variant: 'outline' })),
    ).toBe(true);
    expect(
      isIconOptionVisible(hiStrokeDesc!, resolveIconOptions(hiProvider, { variant: 'solid' })),
    ).toBe(false);
  });

  it('keeps every UI component outside primitives/icons and all of Studio icon-library agnostic', () => {
    const repoRoot = resolve(import.meta.dirname, '../../../../..');
    const scanRoots = [
      join(repoRoot, 'packages/components/ui/src'),
      join(repoRoot, 'apps/studio/src'),
    ];
    const violations: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          if (full.endsWith('primitives/icons')) continue;
          walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          const text = readFileSync(full, 'utf8');
          if (/from\s+['"](?:lucide-react|@iconify-icons\/)/.test(text)) {
            violations.push(full);
          }
        }
      }
    };
    for (const root of scanRoots) walk(root);
    expect(violations).toEqual([]);
  });
});
