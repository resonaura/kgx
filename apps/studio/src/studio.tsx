/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Theme Studio. Built on NavigationSplitView with a single Studio component sidebar, bottom
 * settings bar, and full adoption of the active theme across the entire chrome and preview.
 * Switching to KazumiGX · WASM renders the entire Studio shell through the engine canvas.
 */

import {
  DEFAULT_CARET_STYLE,
  px,
  type CaretAnimation,
  type CaretStyleSpec,
  type CaretVariant,
} from '@kgx/ir';
import {
  Box,
  Button,
  Checkbox,
  getDefaultWebStorage,
  KgxSelect,
  KgxSlider,
  KgxUiProvider,
  ModalControlSizeContext,
  NavigationSplitView,
  RouterProvider,
  Row,
  SegmentedControl,
  Stack,
  Text,
  useRouter,
  useSearchParams,
  type AnyRouterStorage,
  type ControlSize,
  type DesignSource,
  type IconPackId,
  type IconPackOptions,
  type KgxRouter,
  type NavigationSplitVisibility,
} from '@kgx/ui';
import { useMemo, useState } from 'react';
import * as chrome from './chrome.js';
import { useStudioAccent } from './accent.js';
import { IconPackControl, useStudioIcons } from './icons.js';
import { DefaultSize } from './size.js';
import { WasmFrame } from './frame.js';
import {
  PreviewDetail,
  PreviewSidebar,
  PreviewSidebarSearch,
  usePreviewNavigation,
  type PreviewNavigationState,
  type Variant,
} from './preview.js';
import {
  createStudioRouter,
  parseRendererMode,
  STUDIO_RENDERER_PARAM,
  writePersistedRenderer,
  type Renderer,
} from './routes.js';
import { families, themeAppearance } from './themes.js';

type Appearance = 'theme' | 'light' | 'dark';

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
const caretStyleOptions: readonly { readonly value: CaretVariant; readonly label: string }[] = [
  { value: 'plain', label: 'Plain' },
  { value: 'glow', label: 'Glow' },
  { value: 'prismatic', label: 'Prismatic' },
];
const caretAnimationOptions: readonly { readonly value: CaretAnimation; readonly label: string }[] =
  [
    { value: 'pulse', label: 'Pulse' },
    { value: 'blink', label: 'Blink' },
    { value: 'steady', label: 'Steady' },
  ];
const DEFAULT_STUDIO_CARET: CaretStyleSpec = {};

export interface StudioShellProps {
  readonly renderer: Renderer;
  readonly onRendererChange: (value: Renderer) => void;
  readonly columnVisibility: NavigationSplitVisibility;
  readonly onColumnVisibilityChange: (value: NavigationSplitVisibility) => void;
  readonly themeId: string;
  readonly onThemeIdChange: (value: string) => void;
  readonly iconPack: IconPackId;
  readonly onIconPackChange: (value: IconPackId) => void;
  readonly iconOptions?: IconPackOptions;
  readonly onIconOptionsChange?: (value: IconPackOptions) => void;
  readonly appearance: Appearance;
  readonly onAppearanceChange: (value: Appearance) => void;
  readonly variant: Variant;
  readonly onVariantChange: (value: Variant) => void;
  readonly accentControl?: React.ReactNode;
  readonly controlSize?: ControlSize;
  readonly onControlSizeChange?: (value: ControlSize | undefined) => void;
  readonly caret?: CaretStyleSpec;
  readonly onCaretChange?: (value: CaretStyleSpec) => void;
  readonly highContrast: boolean;
  readonly onHighContrastChange: (value: boolean) => void;
  readonly reducedTransparency: boolean;
  readonly onReducedTransparencyChange: (value: boolean) => void;
  readonly reducedMotion: boolean;
  readonly onReducedMotionChange: (value: boolean) => void;
  readonly nav: PreviewNavigationState;
}

export function StudioShell({
  renderer,
  onRendererChange,
  columnVisibility,
  onColumnVisibilityChange,
  themeId,
  onThemeIdChange,
  iconPack,
  onIconPackChange,
  iconOptions,
  onIconOptionsChange,
  appearance,
  onAppearanceChange,
  variant,
  onVariantChange,
  accentControl,
  controlSize,
  onControlSizeChange,
  caret = DEFAULT_STUDIO_CARET,
  onCaretChange,
  highContrast,
  onHighContrastChange,
  reducedTransparency,
  onReducedTransparencyChange,
  reducedMotion,
  onReducedMotionChange,
  nav,
}: StudioShellProps) {
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const caretVariant = caret.variant ?? DEFAULT_CARET_STYLE.variant;
  const caretAnimation = caret.animation ?? DEFAULT_CARET_STYLE.animation;
  const caretWidth = caret.width ?? DEFAULT_CARET_STYLE.width;
  const caretRadius = Math.min(caret.radius ?? caretWidth / 2, caretWidth / 2);
  const caretGlow = caret.glowIntensity ?? DEFAULT_CARET_STYLE.glowIntensity;
  const caretCycle = caret.cycleMs ?? DEFAULT_CARET_STYLE.cycleMs;
  const updateCaret = (patch: Partial<CaretStyleSpec>) => {
    onCaretChange?.({ ...caret, ...patch });
  };
  const inspector = (
    <Stack ariaLabel="Studio settings" gapPx={20} align="stretch">
      <Stack gapPx={10} align="stretch">
        <Text size={12} weight={600} tone="muted">
          Style
        </Text>
        <Row align="center" justify="between" gapPx={6}>
          <Text size={11.5} weight={600} tone="muted">
            Theme
          </Text>
          <Box style={{ layout: { width: px(164) } }}>
            <KgxSelect
              aria-label="Theme"
              value={themeId}
              options={themeOptions}
              onChange={onThemeIdChange}
            />
          </Box>
        </Row>

        <IconPackControl
          iconPack={iconPack}
          onIconPackChange={onIconPackChange}
          iconOptions={iconOptions}
          onIconOptionsChange={onIconOptionsChange}
        />

        {accentControl}
        <DefaultSize controlSize={controlSize} onControlSizeChange={onControlSizeChange} />
        <Row align="center" justify="between" gapPx={6}>
          <Text size={11.5} weight={600} tone="muted">
            Appearance
          </Text>
          <SegmentedControl<Appearance>
            aria-label="Appearance"
            size="sm"
            value={appearance}
            onChange={onAppearanceChange}
            items={[
              { value: 'theme', label: 'Default' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
          />
        </Row>

        <Row align="center" justify="between" gapPx={6}>
          <Text size={11.5} weight={600} tone="muted">
            Buttons
          </Text>
          <Box style={{ layout: { width: px(110) } }}>
            <KgxSelect
              aria-label="Button variant"
              value={variant}
              options={variantOptions}
              onChange={onVariantChange}
            />
          </Box>
        </Row>
      </Stack>
      <Stack gapPx={10} align="stretch">
        <Text size={12} weight={600} tone="muted">
          Accessibility
        </Text>
        <Checkbox label="High contrast" checked={highContrast} onChange={onHighContrastChange} />
        <Checkbox
          label="Reduce transparency"
          checked={reducedTransparency}
          onChange={onReducedTransparencyChange}
        />
        <Checkbox label="Reduce motion" checked={reducedMotion} onChange={onReducedMotionChange} />
      </Stack>
      <Stack gapPx={10} align="stretch">
        <Text size={12} weight={600} tone="muted">
          Caret
        </Text>
        <Row align="center" justify="between" gapPx={6}>
          <Text size={11.5} weight={600} tone="muted">
            Caret
          </Text>
          <Box style={{ layout: { width: px(124) } }}>
            <KgxSelect<CaretVariant>
              aria-label="Caret style"
              value={caretVariant}
              options={caretStyleOptions}
              onChange={(value) => updateCaret({ variant: value })}
            />
          </Box>
        </Row>

        <Row align="center" justify="between" gapPx={6}>
          <Text size={11.5} weight={600} tone="muted">
            Caret motion
          </Text>
          <Box style={{ layout: { width: px(110) } }}>
            <KgxSelect<CaretAnimation>
              aria-label="Caret animation"
              value={caretAnimation}
              options={caretAnimationOptions}
              onChange={(value) => updateCaret({ animation: value })}
            />
          </Box>
        </Row>

        <Row align="center" justify="between" gapPx={6}>
          <Text size={11.5} weight={600} tone="muted">
            Width
          </Text>
          <Box style={{ layout: { width: px(110) } }}>
            <KgxSlider
              aria-label="Caret width"
              min={1}
              max={6}
              step={0.5}
              value={caretWidth}
              onChange={(value) => updateCaret({ width: value })}
            />
          </Box>
          <Text mono size={11.5} tone="muted">{`${caretWidth}px`}</Text>
        </Row>

        <Row align="center" justify="between" gapPx={6}>
          <Text size={11.5} weight={600} tone="muted">
            Radius
          </Text>
          <Box style={{ layout: { width: px(110) } }}>
            <KgxSlider
              aria-label="Caret radius"
              min={0}
              max={caretWidth / 2}
              step={0.25}
              value={caretRadius}
              onChange={(value) => updateCaret({ radius: value })}
            />
          </Box>
          <Text mono size={11.5} tone="muted">{`${caretRadius}px`}</Text>
        </Row>

        {caretVariant !== 'plain' ? (
          <Row align="center" justify="between" gapPx={6}>
            <Text size={11.5} weight={600} tone="muted">
              Glow
            </Text>
            <Box style={{ layout: { width: px(110) } }}>
              <KgxSlider
                aria-label="Caret glow"
                min={0}
                max={1.5}
                step={0.05}
                value={caretGlow}
                onChange={(value) => updateCaret({ glowIntensity: value })}
              />
            </Box>
            <Text mono size={11.5} tone="muted">
              {caretGlow.toFixed(2)}
            </Text>
          </Row>
        ) : null}

        {caretVariant === 'prismatic' ? (
          <Row align="center" justify="between" gapPx={6}>
            <Text size={11.5} weight={600} tone="muted">
              Cycle
            </Text>
            <Box style={{ layout: { width: px(110) } }}>
              <KgxSlider
                aria-label="Caret cycle"
                min={800}
                max={6000}
                step={100}
                value={caretCycle}
                onChange={(value) => updateCaret({ cycleMs: value })}
              />
            </Box>
            <Text mono size={11.5} tone="muted">{`${caretCycle}ms`}</Text>
          </Row>
        ) : null}
      </Stack>
    </Stack>
  );
  return (
    <Stack gapPx={0} align="stretch" style={chrome.page}>
      <Box style={chrome.stage}>
        <NavigationSplitView
          id="studio-split-view"
          columnVisibility={columnVisibility}
          onColumnVisibilityChange={onColumnVisibilityChange}
          sidebarWidth={256}
          minHeight={0}
          detailPadding={0}
          style={chrome.split}
          sidebarHeader={<PreviewSidebarSearch nav={nav} />}
          sidebar={<PreviewSidebar nav={nav} />}
          detailHeaderTrailing={
            <Row align="center" gapPx={8}>
              <SegmentedControl<Renderer>
                aria-label="Renderer"
                size="sm"
                value={renderer}
                onChange={onRendererChange}
                items={[
                  { value: 'dom', label: 'DOM' },
                  { value: 'wasm', label: 'KazumiGX · WASM' },
                ]}
              />
              <Button size="sm" onPress={() => setInspectorOpen(!inspectorOpen)}>
                Inspector
              </Button>
            </Row>
          }
          inspector={
            <ModalControlSizeContext.Provider value="sm">
              {inspector}
            </ModalControlSizeContext.Provider>
          }
          inspectorOpen={inspectorOpen}
          inspectorWidth={300}
          inspectorHeader={
            <Text size={13} weight={600}>
              Studio
            </Text>
          }
          detail={<PreviewDetail nav={nav} />}
        />
      </Box>
    </Stack>
  );
}

function StudioRoot({
  initialRenderer = 'dom',
  storage,
}: {
  readonly initialRenderer?: Renderer;
  readonly storage?: AnyRouterStorage | null;
}) {
  const router = useRouter();
  const [searchParams, setSearchParams] = useSearchParams();
  const [themeId, setThemeId] = useState<string>('mizu');
  const icons = useStudioIcons();
  const [appearance, setAppearance] = useState<Appearance>('theme');
  const [variant, setVariant] = useState<Variant>('filled');
  const [controlSize, setControlSize] = useState<ControlSize>();
  const [caret, setCaret] = useState<CaretStyleSpec>(DEFAULT_STUDIO_CARET);
  const [columnVisibility, setColumnVisibility] = useState<NavigationSplitVisibility>('all');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [reducedTransparency, setReducedTransparency] = useState(false);
  const [highContrast, setHighContrast] = useState(false);

  const renderer: Renderer =
    parseRendererMode(searchParams[STUDIO_RENDERER_PARAM]) ?? initialRenderer;
  const handleRendererChange = (next: Renderer) => {
    const targetStorage = storage === null ? undefined : (storage ?? getDefaultWebStorage());
    writePersistedRenderer(targetStorage, next);
    setSearchParams({ [STUDIO_RENDERER_PARAM]: next }, { replace: true });
  };

  const theme = designs.find(({ id }) => id === themeId) ?? families[0].theme;
  const mode = appearance === 'theme' ? themeAppearance(theme) : appearance;
  const viewport = useMemo(() => ({ reducedMotion, highContrast }), [reducedMotion, highContrast]);
  const accent = useStudioAccent(theme, mode);
  const preview = {
    designSelection: accent.selection,
    windowTint: accent.windowTint,
    design: theme,
    mode,
    reducedTransparency,
    viewport,
    iconPack: icons.iconPack,
    iconOptions: icons.iconOptions,
    caret,
    controlSize,
  } as const;
  const nav = usePreviewNavigation(theme.name, variant);

  const shell = (
    <StudioShell
      renderer={renderer}
      onRendererChange={handleRendererChange}
      columnVisibility={columnVisibility}
      onColumnVisibilityChange={setColumnVisibility}
      accentControl={accent.control}
      themeId={themeId}
      onThemeIdChange={setThemeId}
      iconPack={icons.iconPack}
      onIconPackChange={icons.setIconPack}
      iconOptions={icons.iconOptions}
      onIconOptionsChange={icons.setIconOptions}
      appearance={appearance}
      onAppearanceChange={setAppearance}
      variant={variant}
      onVariantChange={setVariant}
      controlSize={controlSize}
      onControlSizeChange={setControlSize}
      caret={caret}
      onCaretChange={setCaret}
      highContrast={highContrast}
      onHighContrastChange={setHighContrast}
      reducedTransparency={reducedTransparency}
      onReducedTransparencyChange={setReducedTransparency}
      reducedMotion={reducedMotion}
      onReducedMotionChange={setReducedMotion}
      nav={nav}
    />
  );

  return (
    <KgxUiProvider {...preview} router={router}>
      <Box style={chrome.viewport}>
        {renderer === 'dom' ? shell : null}
        <WasmFrame active={renderer === 'wasm'} router={router} {...preview}>
          {shell}
        </WasmFrame>
      </Box>
    </KgxUiProvider>
  );
}

export interface StudioProps {
  readonly initialRenderer?: Renderer;
  readonly router?: KgxRouter;
  readonly storage?: AnyRouterStorage | null;
}

export function Studio(props: StudioProps) {
  const { initialRenderer, router: providedRouter, storage } = props;
  const [ownedRouter] = useState<KgxRouter | null>(() =>
    providedRouter ? null : createStudioRouter({ initialRenderer, storage }),
  );
  const router = providedRouter ?? ownedRouter!;
  return (
    <RouterProvider router={router}>
      <StudioRoot initialRenderer={initialRenderer} storage={storage} />
    </RouterProvider>
  );
}
