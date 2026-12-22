/* SPDX-License-Identifier: Apache-2.0. */
import { useState } from 'react';
import { px } from '@kgx/ir';
import {
  AngularGradient,
  AsyncImage,
  Button,
  Capsule,
  Carousel,
  Chip,
  Circle,
  ContainerRelativeShape,
  ContainerShapeProvider,
  ContentUnavailableView,
  Ellipse,
  EllipticalGradient,
  EmojiPicker,
  FloatingTOC,
  Gauge,
  Grid,
  HoloCard,
  HStack,
  ICON_PACK_OPTIONS,
  KgxIcon,
  KgxIconProvider,
  KgxSelect,
  LinearGradient,
  Map,
  MaterialSurface,
  MeshGradient,
  Path,
  ProgressView,
  RadialGradient,
  Rectangle,
  RoundedRectangle,
  Row,
  Stack,
  Text,
  Timeline,
  TipView,
  UnevenRoundedRectangle,
  VStack,
  type IconPackId,
  type IconPackOptions,
  type SemanticIconName,
} from '@kgx/ui';
import { IconPackOptionFields } from '../../icons.js';
import type { Specimen } from '../types.js';

export const extraDisplaySpecimens: readonly Specimen[] = [
  {
    name: 'HoloCard',
    description:
      'Pointer-tracked iridescent card responding to cursor position across light/dark themes.',
    render: () => (
      <HoloCard>
        <Stack gapPx={6}>
          <Text size={15} weight={700}>
            KazumiGX Studio Pass
          </Text>
          <Text size={12.5} tone="muted">
            Move pointer across card surface
          </Text>
        </Stack>
      </HoloCard>
    ),
  },
  {
    name: 'Carousel',
    description: 'Slide deck with previous/next navigation and dot pagination indicators.',
    wide: true,
    render: () => (
      <Carousel>
        <Carousel.Content>
          <Carousel.Item>
            <Text size={14} weight={600}>
              Slide 1 — Unified Scene IR
            </Text>
          </Carousel.Item>
          <Carousel.Item>
            <Text size={14} weight={600}>
              Slide 2 — Multi-Theme Contracts
            </Text>
          </Carousel.Item>
          <Carousel.Item>
            <Text size={14} weight={600}>
              Slide 3 — Hardware Telemetry
            </Text>
          </Carousel.Item>
        </Carousel.Content>
        <Row gapPx={8} align="center" justify="between">
          <Row gapPx={6}>
            <Carousel.Previous />
            <Carousel.Next />
          </Row>
          <Carousel.Dots />
        </Row>
      </Carousel>
    ),
  },
  {
    name: 'FloatingTOC',
    description: 'Collapsible document outline highlighting nested section levels.',
    render: () => (
      <FloatingTOC defaultOpen>
        <FloatingTOC.Trigger>On this page</FloatingTOC.Trigger>
        <FloatingTOC.Content>
          <FloatingTOC.Item active>Overview</FloatingTOC.Item>
          <FloatingTOC.Item level={1}>Anatomy</FloatingTOC.Item>
          <FloatingTOC.Item level={1}>Accessibility</FloatingTOC.Item>
          <FloatingTOC.Item>API Reference</FloatingTOC.Item>
        </FloatingTOC.Content>
      </FloatingTOC>
    ),
  },
  {
    name: 'Timeline',
    description: 'Chronological milestone rail with status markers and connecting stems.',
    render: () => (
      <Timeline>
        <Timeline.Item status="success">
          <Timeline.Rail>
            <Timeline.Marker />
            <Timeline.Connector />
          </Timeline.Rail>
          <Timeline.Content>
            <Text size={13.5} weight={600}>
              Theme tokens compiled
            </Text>
            <Text size={12} tone="muted">
              37 workspace packages linked
            </Text>
          </Timeline.Content>
        </Timeline.Item>
        <Timeline.Item status="accent">
          <Timeline.Rail>
            <Timeline.Marker />
          </Timeline.Rail>
          <Timeline.Content>
            <Text size={13.5} weight={600}>
              Interactive studio ready
            </Text>
            <Text size={12} tone="muted">
              DOM & WebGPU previews active
            </Text>
          </Timeline.Content>
        </Timeline.Item>
      </Timeline>
    ),
  },
  {
    name: 'EmojiPicker',
    description: 'Searchable reaction picker popover returning unicode emoji selections.',
    render: () => <EmojiPicker />,
  },
  {
    name: 'Map',
    description:
      'Projected vector coordinate canvas with markers, popups, routes, and zoom controls.',
    wide: true,
    render: () => (
      <Map center={[30.52, 50.45]} zoom={11}>
        <Map.Marker longitude={30.52} latitude={50.45}>
          <Map.MarkerDot />
        </Map.Marker>
        <Map.Controls />
      </Map>
    ),
  },
  {
    name: 'IconProvider',
    description:
      'Pluggable vector icon provider supporting 23+ packs (Lucide, Material Symbols, Fluent, Heroicons, Tabler, Phosphor, Untitled UI, Atlas, etc.) and custom overrides.',
    wide: true,
    render: () => <IconPackSpecimen />,
  },
  {
    name: 'Gauge',
    description: 'Linear capacity and circular accessory gauges built on Meter and ProgressCircle.',
    render: () => (
      <HStack spacing={20}>
        <Gauge
          value={72}
          label="GPU Load"
          minimumValueLabel="0%"
          maximumValueLabel="100%"
          color="accent"
        />
        <Gauge value={86} label="Health" gaugeStyle="accessoryCircular" color="success" />
      </HStack>
    ),
  },
  {
    name: 'ProgressView',
    description:
      'Unified determinate and indeterminate progress indicator in linear or circular style.',
    render: () => (
      <VStack spacing={12}>
        <ProgressView value={64} label="Uploading artifacts..." />
        <ProgressView progressViewStyle="circular" label="Indexing symbols..." />
      </VStack>
    ),
  },
  {
    name: 'ContentUnavailableView',
    description: 'Structured empty or search-miss placeholder built over EmptyState.',
    wide: true,
    render: () => (
      <ContentUnavailableView
        title="No Matching Plugins"
        systemImage="search"
        description="Try clearing filters or switching workspace directories."
        actions={
          <Button size="sm" variant="secondary">
            Clear Filters
          </Button>
        }
      />
    ),
  },
  {
    name: 'AsyncImage',
    description:
      'Three-phase async image container rendering loading, empty/error fallback, or loaded image.',
    render: () => <AsyncImage src={undefined} width={180} height={96} />,
  },
  {
    name: 'Shapes (Primitives & Path)',
    description:
      'Geometric Rectangle, RoundedRectangle, UnevenRoundedRectangle, Circle, Capsule, Ellipse, and Path views.',
    wide: true,
    render: () => (
      <HStack spacing={12} wrap>
        <Rectangle fill="accent" width={56} height={36} />
        <RoundedRectangle fill="info" cornerRadius={10} width={64} height={36} />
        <UnevenRoundedRectangle
          fill="success"
          topLeadingRadius={16}
          bottomTrailingRadius={16}
          width={64}
          height={36}
        />
        <Circle fill="warning" size={38} />
        <Capsule fill="accent" width={80} height={34} />
        <Ellipse fill="info" width={72} height={38} />
        <Path
          d="M 8 32 Q 32 4 56 32 T 92 20"
          width={96}
          height={40}
          viewWidth={100}
          viewHeight={40}
          stroke="accent"
        />
      </HStack>
    ),
  },
  {
    name: 'Gradients (Linear, Radial, Elliptical, Angular, Mesh)',
    description:
      'Declarative linear, radial, elliptical, angular/conic, and 2D mesh gradient surfaces.',
    wide: true,
    render: () => (
      <HStack spacing={12} wrap>
        <LinearGradient colors={['accent', 'info']} width={140} height={72} />
        <RadialGradient colors={['accent', 'surfaceSecondary']} width={140} height={72} />
        <EllipticalGradient
          colors={['info', 'accent', 'surfaceSecondary']}
          width={140}
          height={72}
        />
        <AngularGradient
          colors={['accent', 'success', 'warning', 'accent']}
          width={140}
          height={72}
        />
        <MeshGradient colors={['accent', 'info', 'success', 'warning']} width={140} height={72} />
      </HStack>
    ),
  },
  {
    name: 'ContainerRelativeShape',
    description:
      'Concentric rounded shape automatically deriving its radius from its enclosing container.',
    render: () => (
      <ContainerShapeProvider radiusPx={22}>
        <MaterialSurface material="regular" radiusPx={22} paddingPx={8}>
          <ContainerRelativeShape
            inset={8}
            fill="surfaceSecondary"
            stroke="accent"
            strokeWidth={1}
            height={54}
          >
            <Row
              align="center"
              justify="center"
              style={{ layout: { height: { unit: 'pct', value: 100 } } }}
            >
              <Text size={12.5} weight={600} tone="primary">
                Concentric Inner Surface
              </Text>
            </Row>
          </ContainerRelativeShape>
        </MaterialSurface>
      </ContainerShapeProvider>
    ),
  },
  {
    name: 'MaterialSurface',
    description:
      'Translucent material tiers (ultraThin, thin, regular, thick, bar, glass) backed by KGX shaders.',
    wide: true,
    render: () => (
      <HStack spacing={10} wrap>
        <MaterialSurface material="ultraThin" paddingPx={12}>
          <Text size={12} weight={600}>
            ultraThin
          </Text>
        </MaterialSurface>
        <MaterialSurface material="regular" paddingPx={12}>
          <Text size={12} weight={600}>
            regular
          </Text>
        </MaterialSurface>
        <MaterialSurface material="thick" paddingPx={12}>
          <Text size={12} weight={600}>
            thick
          </Text>
        </MaterialSurface>
        <MaterialSurface material="glass" interactive paddingPx={12}>
          <Text size={12} weight={600}>
            interactive glass
          </Text>
        </MaterialSurface>
      </HStack>
    ),
  },
  {
    name: 'TipView',
    description:
      'Contextual onboarding tip card with tinted icon badge, dismiss trigger, and inline actions.',
    wide: true,
    render: () => (
      <TipView
        icon="sparkles"
        title="Switch themes live"
        message="Choose any preset in the left rail to preview materials, radii, and typography across DOM and WASM."
        actions={[{ id: 'learn', label: 'Explore Themes' }]}
      />
    ),
  },
];

const PREVIEW_ICONS: readonly SemanticIconName[] = [
  'check',
  'close',
  'search',
  'plus',
  'minus',
  'calendar',
  'clock',
  'sparkles',
  'bot',
  'user',
  'wrench',
  'mic',
  'volume-2',
  'play',
  'pause',
  'copy',
  'trash',
  'upload',
  'file',
  'folder',
  'settings',
  'trending-up',
  'warning',
  'star',
];

function IconPackSpecimen() {
  const [pack, setPack] = useState<IconPackId>('material-symbols');
  const [optionsByPack, setOptionsByPack] = useState<Readonly<Record<string, IconPackOptions>>>({});
  const iconOptions = optionsByPack[pack];
  return (
    <Stack gapPx={12}>
      <Row gapPx={10} align="center" wrap>
        <KgxSelect
          aria-label="Preview icon pack"
          value={pack}
          options={ICON_PACK_OPTIONS.map((p) => ({
            value: p.id,
            label: `${p.label} (${p.license ?? 'MIT'})`,
          }))}
          onChange={(v) => setPack(v as IconPackId)}
        />
        <Chip
          size="sm"
          variant="soft"
          color="accent"
        >{`${ICON_PACK_OPTIONS.length} built-in libraries`}</Chip>
      </Row>
      <Stack gapPx={8} style={{ layout: { maxWidth: px(300) } }}>
        <IconPackOptionFields
          iconPack={pack}
          iconOptions={iconOptions}
          onIconOptionsChange={(next) => setOptionsByPack((prev) => ({ ...prev, [pack]: next }))}
        />
      </Stack>
      <KgxIconProvider iconPack={pack} iconOptions={iconOptions}>
        <Grid columns={6} gapPx={8}>
          {PREVIEW_ICONS.map((iconName) => (
            <Row key={iconName} gapPx={6} align="center">
              <KgxIcon name={iconName} size={16} />
              <Text mono size={11} tone="muted">
                {iconName}
              </Text>
            </Row>
          ))}
        </Grid>
      </KgxIconProvider>
    </Stack>
  );
}
