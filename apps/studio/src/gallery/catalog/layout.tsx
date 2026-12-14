/* SPDX-License-Identifier: Apache-2.0. */
import {
  Badge,
  Button,
  Canvas,
  Chip,
  Color,
  ControlGroup,
  EmptyView,
  ForEach,
  Form,
  GeometryReader,
  GridRow,
  Group,
  GroupBox,
  HSplitView,
  HStack,
  KgxIcon,
  Label,
  LabeledContent,
  LazyHGrid,
  LazyHStack,
  LazyVGrid,
  LazyVStack,
  PhaseAnimator,
  ScrollAnchor,
  ScrollView,
  ScrollViewReader,
  Searchable,
  Section,
  Spacer,
  Text,
  TimelineView,
  Toggle,
  ViewThatFits,
  VSplitView,
  VStack,
  ZStack,
} from '@kgx/ui';
import { SolidMaterial, colorToken, corners, insets, px } from '@kgx/ir';
import type { Category } from '../types.js';
import { scrollbarSpecimen } from './scrollbar-specimen.js';

export const layoutCategory: Category = {
  id: 'layout-containers',
  title: 'Layout & Containers',
  specimens: [
    scrollbarSpecimen,
    {
      name: 'VStack',
      description:
        'Vertical stack container organizing children along a column axis with configurable alignment and spacing.',
      render: () => (
        <VStack spacing={8}>
          <Chip variant="soft" color="accent">
            Leading item 1
          </Chip>
          <Chip variant="soft">Leading item 2</Chip>
        </VStack>
      ),
    },
    {
      name: 'HStack',
      description:
        'Horizontal row container laying out items side by side with cross-axis alignment.',
      render: () => (
        <HStack spacing={10}>
          <KgxIcon name="sparkles" size={16} />
          <Text size={14} weight={600}>
            Status nominal
          </Text>
          <Chip size="sm" color="success" variant="soft">
            Active
          </Chip>
        </HStack>
      ),
    },
    {
      name: 'ZStack',
      description: 'Layered depth container overlaying children cleanly using 9-point alignment.',
      render: () => (
        <ZStack alignment="topTrailing">
          <Badge
            color="accent"
            variant="primary"
            style={{
              layout: { width: px(120), height: px(64) },
              corners: corners(12),
              material: new SolidMaterial(colorToken('surfaceSecondary')),
            }}
          >
            Preview Layer
          </Badge>
          <Chip size="sm" color="success" variant="primary">
            Live
          </Chip>
        </ZStack>
      ),
    },
    {
      name: 'Spacer',
      description: 'Flexible expanding gap filling remaining axis length inside VStack or HStack.',
      render: () => (
        <HStack spacing={8}>
          <Text size={13.5} weight={600}>
            Leading
          </Text>
          <Spacer />
          <Text mono size={12.5} tone="muted">
            Trailing
          </Text>
        </HStack>
      ),
    },
    {
      name: 'GroupBox',
      description:
        'Labeled grouped surface panel for logically related settings or inspector controls.',
      render: () => (
        <GroupBox label="Telemetry Configuration">
          <LabeledContent label="Sample rate" value="100 Hz" />
          <LabeledContent label="Buffer depth" value="512 frames" />
        </GroupBox>
      ),
    },
    {
      name: 'Section',
      description:
        'Form or list section supporting header, footer, hairline row dividers, and collapsible mode.',
      wide: true,
      render: () => (
        <Form formStyle="grouped">
          <Section
            header="Sync Engine"
            footer="Changes take effect immediately across active nodes."
            collapsible
          >
            <LabeledContent label="Endpoint" value="wss://cluster.local" />
            <Toggle label="Automatic failover" defaultOn />
          </Section>
        </Form>
      ),
    },
    {
      name: 'LabeledContent',
      description:
        'Aligned label-value pair adapting between edge-to-edge and two-column Form layouts.',
      render: () => (
        <VStack spacing={8}>
          <LabeledContent label="Renderer" description="Active backend" value="Metal" />
          <LabeledContent
            label="Icon Pack"
            value={
              <Chip size="sm" variant="soft">
                Pluggable
              </Chip>
            }
          />
        </VStack>
      ),
    },
    {
      name: 'ControlGroup',
      description: 'Grouped action strip uniting multiple buttons along one cohesive edge.',
      render: () => (
        <ControlGroup>
          <Button size="sm" variant="secondary" icon={<KgxIcon name="play" size={14} />}>
            Run
          </Button>
          <Button size="sm" variant="secondary" icon={<KgxIcon name="pause" size={14} />}>
            Pause
          </Button>
          <Button size="sm" variant="secondary" icon={<KgxIcon name="stop" size={14} />}>
            Stop
          </Button>
        </ControlGroup>
      ),
    },
    {
      name: 'LazyVGrid',
      description:
        'Multi-column adaptive/fixed grid layout calculating responsive column counts on resize.',
      wide: true,
      render: () => (
        <LazyVGrid columns={[{ kind: 'adaptive', min: 110 }]} spacing={8}>
          {['Compute', 'Storage', 'Shaders', 'Audio'].map((tile) => (
            <Group key={tile}>
              <Chip variant="soft" style={{ layout: { width: px(110), padding: insets(8) } }}>
                {tile}
              </Chip>
            </Group>
          ))}
        </LazyVGrid>
      ),
    },
    {
      name: 'LazyHGrid',
      description: 'Horizontally scrolling multi-row grid arranging items into equal row tracks.',
      render: () => (
        <LazyHGrid rows={2} spacing={8}>
          {['01', '02', '03', '04', '05', '06'].map((id) => (
            <Chip key={id} variant="soft">{`Node ${id}`}</Chip>
          ))}
        </LazyHGrid>
      ),
    },
    {
      name: 'LazyVStack',
      description: 'Scrollable vertical stack container with bounded viewport height.',
      render: () => (
        <LazyVStack maxHeight={110} spacing={6}>
          {['Event A', 'Event B', 'Event C', 'Event D'].map((item) => (
            <Text key={item} size={13}>
              {item}
            </Text>
          ))}
        </LazyVStack>
      ),
    },
    {
      name: 'LazyHStack',
      description: 'Horizontally scrolling row container for overflow chips and quick strips.',
      render: () => (
        <LazyHStack spacing={8}>
          {['Overview', 'Logs', 'Metrics', 'Traces', 'Alerts', 'Settings'].map((tab) => (
            <Chip key={tab} variant="soft">
              {tab}
            </Chip>
          ))}
        </LazyHStack>
      ),
    },
    {
      name: 'ViewThatFits',
      description:
        'Responsive container choosing the first layout variant whose minimum width threshold fits.',
      render: () => (
        <ViewThatFits minWidths={[360]}>
          <HStack spacing={12}>
            <Label title="Full Horizontal Layout" icon="sparkles" />
            <Chip size="sm" color="success" variant="soft">
              Expanded
            </Chip>
          </HStack>
          <VStack spacing={4}>
            <Label title="Compact Vertical Fallback" icon="sparkles" />
          </VStack>
        </ViewThatFits>
      ),
    },
    {
      name: 'TimelineView',
      description:
        'Periodic scheduler re-rendering timestamped content while respecting reduced-motion preferences.',
      render: () => (
        <TimelineView intervalMs={1000}>
          {({ date }) => (
            <Text mono size={14} weight={600}>
              {date.toISOString().slice(11, 19)}
            </Text>
          )}
        </TimelineView>
      ),
    },
    {
      name: 'Canvas',
      description:
        'Immediate-mode 2D drawing surface backed by CanvasSurface for custom vector scenes.',
      render: () => (
        <Canvas
          width={260}
          height={110}
          onDraw={(ctx, { width, height }) => {
            ctx.strokeStyle = '#3b82f6';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            for (let x = 0; x <= width; x += 6) {
              const y = height / 2 + Math.sin(x * 0.05) * 28;
              if (x === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
          }}
        />
      ),
    },
    {
      name: 'ForEach & GridRow',
      description: 'Keyed declarative collection iterator and 2D row layout container.',
      render: () => (
        <VStack spacing={8}>
          <ForEach data={['Alpha', 'Beta', 'Gamma']}>
            {(item, i) => (
              <GridRow spacing={10}>
                <Text mono size={12} tone="muted">{`0${i + 1}`}</Text>
                <Chip variant="soft">{item}</Chip>
              </GridRow>
            )}
          </ForEach>
          <EmptyView />
        </VStack>
      ),
    },
    {
      name: 'GeometryReader',
      description:
        'Container measuring live bounds and providing dimensions to its child render function.',
      render: () => (
        <GeometryReader style={{ layout: { height: px(56) } }}>
          {({ size }) => (
            <HStack spacing={8}>
              <Chip
                variant="soft"
                color="accent"
              >{`${Math.round(size.width)} × ${Math.round(size.height)} px`}</Chip>
              <Color color="accent" width={40} height={24} />
            </HStack>
          )}
        </GeometryReader>
      ),
    },
    {
      name: 'ScrollViewReader',
      description:
        'Programmatic scroll proxy jumping cleanly to registered child ScrollAnchor IDs.',
      render: () => (
        <ScrollViewReader>
          {(proxy) => (
            <VStack spacing={8}>
              <HStack spacing={8}>
                <Button size="sm" variant="secondary" onPress={() => proxy.scrollTo('anchor-top')}>
                  Top
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={() => proxy.scrollTo('anchor-bottom')}
                >
                  Bottom
                </Button>
              </HStack>
              <ScrollView style={{ layout: { height: px(100), padding: insets(8), gap: px(6) } }}>
                <ScrollAnchor id="anchor-top">
                  <Text size={12}>Top section</Text>
                </ScrollAnchor>
                {Array.from({ length: 8 }, (_, idx) => (
                  <Text key={idx} size={12} tone="muted">{`Row ${idx + 1}`}</Text>
                ))}
                <ScrollAnchor id="anchor-bottom">
                  <Text size={12} weight={600}>
                    Bottom target
                  </Text>
                </ScrollAnchor>
              </ScrollView>
            </VStack>
          )}
        </ScrollViewReader>
      ),
    },
    {
      name: 'PhaseAnimator',
      description: 'Declarative multi-phase state animator respecting reduced-motion settings.',
      render: () => (
        <PhaseAnimator phases={['idle', 'active', 'ready'] as const} intervalMs={900}>
          {(phase) => (
            <Chip
              variant="soft"
              color={phase === 'active' ? 'accent' : 'default'}
            >{`Phase: ${phase}`}</Chip>
          )}
        </PhaseAnimator>
      ),
    },
    {
      name: 'HSplitView & VSplitView',
      description:
        'Draggable desktop horizontal and vertical split-view panes backed by Resizable.',
      wide: true,
      render: () => (
        <VStack spacing={10}>
          <HSplitView minHeight={110} defaultSizes={[38, 62]}>
            <Text size={12.5} weight={600}>
              Sidebar Pane
            </Text>
            <Text size={12.5} tone="secondary">
              Primary Workspace Detail
            </Text>
          </HSplitView>
          <VSplitView minHeight={120} defaultSizes={[50, 50]}>
            <Text size={12.5} weight={600}>
              Top Editor Pane
            </Text>
            <Text size={12.5} tone="secondary">
              Bottom Diagnostics Console
            </Text>
          </VSplitView>
        </VStack>
      ),
    },
    {
      name: 'Searchable',
      description:
        'Declarative searchable container combining search field, scope rail, and live suggestions.',
      wide: true,
      render: () => (
        <Searchable
          prompt="Filter shaders and primitives…"
          scopes={[
            { value: 'all', label: 'All' },
            { value: 'ui', label: 'Controls' },
            { value: 'gpu', label: 'Shaders' },
          ]}
          suggestions={['Liquid Glass', 'ScrollView', 'MaterialSurface', 'Gauge']}
        >
          {({ query, scope }) => (
            <Text size={12.5} tone="muted">
              {`Scope: ${scope ?? 'all'} · Query: ${query || '(none)'}`}
            </Text>
          )}
        </Searchable>
      ),
    },
  ],
};
