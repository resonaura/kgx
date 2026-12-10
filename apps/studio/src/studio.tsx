/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * Theme Studio. The chrome is written with @kgx/ui primitives in the neutral Base theme; only
 * the preview frame takes the selected theme. The preview renders through the DOM renderer or
 * through the KazumiGX engine compiled to WebAssembly.
 */

import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Checkbox,
  HausSelect,
  HausUiProvider,
  SegmentedControl,
  Sidebar,
  SidebarContent,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarInset,
  SidebarProvider,
  SidebarSection,
  Stack,
  Toolbar,
  ToolbarTitle,
  type DesignSource,
} from '@kgx/ui';
import { base } from '@kgx/theme-base';
import { families, themeAppearance } from './themes.js';
import { Preview, type Variant } from './preview.js';
import { Inspector } from './inspector.js';
import { WasmFrame } from './frame.js';
import * as chrome from './chrome.js';

type Appearance = 'theme' | 'light' | 'dark';
type Renderer = 'dom' | 'wasm';

const designs: readonly DesignSource[] = families.flatMap(({ theme, presets }): DesignSource[] => [
  theme,
  ...presets,
]);
const themeOptions = families.flatMap(({ theme, presets }) => [
  { value: theme.id, label: theme.name },
  ...presets.map((preset) => ({ value: preset.id, label: `${theme.name} · ${preset.name}` })),
]);
const variantOptions = (['plain', 'filled', 'glass'] as const).map((value) => ({
  value,
  label: value,
}));

function useSystemDark(): boolean {
  const query = '(prefers-color-scheme: dark)';
  const [dark, setDark] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const list = matchMedia(query);
    const update = () => setDark(list.matches);
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, []);
  return dark;
}

export function Studio() {
  const [themeId, setThemeId] = useState<string>('mizu');
  const [appearance, setAppearance] = useState<Appearance>('theme');
  const [variant, setVariant] = useState<Variant>('filled');
  const [renderer, setRenderer] = useState<Renderer>('dom');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [reducedTransparency, setReducedTransparency] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const chromeMode = useSystemDark() ? 'dark' : 'light';
  const theme = designs.find(({ id }) => id === themeId) ?? families[0].theme;
  const mode = appearance === 'theme' ? themeAppearance(theme) : appearance;
  const viewport = useMemo(() => ({ reducedMotion, highContrast }), [reducedMotion, highContrast]);
  const settings = { appearance, renderer, highContrast, reducedMotion, reducedTransparency };
  const preview = { design: theme, mode, reducedTransparency, viewport } as const;

  return (
    <HausUiProvider design={base} mode={chromeMode}>
      <Stack gapPx={0} align="stretch" style={chrome.page}>
        <Toolbar aria-label="Theme Studio">
          <ToolbarTitle title="KazumiGX" subtitle="Theme Studio" />
          <SegmentedControl<Renderer>
            aria-label="Renderer"
            size="sm"
            value={renderer}
            onChange={setRenderer}
            items={[
              { value: 'dom', label: 'DOM' },
              { value: 'wasm', label: 'KazumiGX · WASM' },
            ]}
          />
        </Toolbar>
        <SidebarProvider defaultOpen style={chrome.workspace}>
          <Sidebar side="start" collapsible="none" aria-label="Theme settings">
            <SidebarContent>
              <SidebarSection>
                <SidebarGroupLabel>Theme</SidebarGroupLabel>
                <SidebarGroupContent>
                  <HausSelect
                    aria-label="Theme"
                    value={themeId}
                    options={themeOptions}
                    onChange={setThemeId}
                  />
                </SidebarGroupContent>
              </SidebarSection>
              <SidebarSection>
                <SidebarGroupLabel>Appearance</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SegmentedControl<Appearance>
                    aria-label="Appearance"
                    size="sm"
                    value={appearance}
                    onChange={setAppearance}
                    items={[
                      { value: 'theme', label: 'Default' },
                      { value: 'light', label: 'Light' },
                      { value: 'dark', label: 'Dark' },
                    ]}
                  />
                </SidebarGroupContent>
              </SidebarSection>
              <SidebarSection>
                <SidebarGroupLabel>Button variant</SidebarGroupLabel>
                <SidebarGroupContent>
                  <HausSelect
                    aria-label="Button variant"
                    value={variant}
                    options={variantOptions}
                    onChange={setVariant}
                  />
                </SidebarGroupContent>
              </SidebarSection>
              <SidebarSection>
                <SidebarGroupLabel>Accessibility</SidebarGroupLabel>
                <SidebarGroupContent>
                  <Stack gapPx={6}>
                    <Checkbox
                      label="High contrast"
                      checked={highContrast}
                      onChange={setHighContrast}
                    />
                    <Checkbox
                      label="Reduce transparency"
                      checked={reducedTransparency}
                      onChange={setReducedTransparency}
                    />
                    <Checkbox
                      label="Reduce motion"
                      checked={reducedMotion}
                      onChange={setReducedMotion}
                    />
                  </Stack>
                </SidebarGroupContent>
              </SidebarSection>
            </SidebarContent>
          </Sidebar>
          <SidebarInset style={chrome.stage}>
            {renderer === 'dom' ? (
              <Box style={chrome.frame}>
                <HausUiProvider {...preview}>
                  <Preview name={theme.name} variant={variant} />
                </HausUiProvider>
              </Box>
            ) : null}
            <WasmFrame active={renderer === 'wasm'} {...preview}>
              <Preview name={theme.name} variant={variant} />
            </WasmFrame>
          </SidebarInset>
          <HausUiProvider {...preview}>
            <Inspector variant={variant} settings={settings} chromeMode={chromeMode} />
          </HausUiProvider>
        </SidebarProvider>
      </Stack>
    </HausUiProvider>
  );
}
