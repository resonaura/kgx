/* SPDX-License-Identifier: Apache-2.0. */
import { useState } from 'react';
import {
  Button,
  ConcentricRectangle,
  EditButton,
  EditModeProvider,
  Glass,
  GlassEffectContainer,
  HStack,
  List,
  ListRow,
  NavigationLink,
  NavigationStack,
  Picker,
  PopoverTip,
  SymbolView,
  Text,
  VStack,
} from '@kgx/ui';
import { colorToken } from '@kgx/ir';
import type { Category } from '../types.js';

function PopoverTipDemo() {
  const [open, setOpen] = useState(false);
  return (
    <PopoverTip
      title="Liquid Glass Tip"
      message="PopoverTip composes Popover and TipView with dismiss and quick actions."
      icon="sparkles"
      isPresented={open}
      onPresentedChange={setOpen}
      actions={[{ id: 'ok', label: 'Got it', onPress: () => setOpen(false) }]}
    >
      <Button size="sm" variant="secondary" onPress={() => setOpen((v) => !v)}>
        {open ? 'Hide PopoverTip' : 'Show PopoverTip'}
      </Button>
    </PopoverTip>
  );
}

function SymbolEffectsDemo() {
  const [trigger, setTrigger] = useState(0);
  const [active, setActive] = useState(true);
  return (
    <VStack spacing={10}>
      <HStack spacing={12} wrap>
        <SymbolView
          systemName="sparkles"
          size={20}
          renderingMode="palette"
          color="accent"
          secondaryColor="info"
          effect="bounce"
          trigger={trigger}
        />
        <SymbolView
          systemName="star.fill"
          size={20}
          renderingMode="hierarchical"
          color="warning"
          effect="wiggle"
          trigger={trigger}
        />
        <SymbolView
          systemName="arrow.clockwise"
          size={20}
          renderingMode="multicolor"
          effect="rotate"
          isActive={active}
        />
        <SymbolView
          systemName="clock.fill"
          size={20}
          renderingMode="hierarchical"
          color="success"
          effect="breathe"
          isActive={active}
        />
      </HStack>
      <HStack spacing={8}>
        <Button size="sm" variant="primary" onPress={() => setTrigger((n) => n + 1)}>
          Trigger Bounce / Wiggle
        </Button>
        <Button size="sm" variant="outline" onPress={() => setActive((v) => !v)}>
          {active ? 'Pause Continuous' : 'Resume Continuous'}
        </Button>
      </HStack>
    </VStack>
  );
}

function InteractiveListDemo() {
  const [items, setItems] = useState([
    { id: 'wifi', title: 'Wi-Fi', icon: 'share', badge: 'Connected' },
    { id: 'display', title: 'Display & Glass', icon: 'sparkles', badge: '120 Hz' },
    { id: 'security', title: 'Privacy & Keys', icon: 'settings', badge: 2 },
  ]);
  const [selectedId, setSelectedId] = useState('wifi');
  const [refreshes, setRefreshes] = useState(0);

  return (
    <EditModeProvider>
      <VStack spacing={10}>
        <HStack spacing={8}>
          <EditButton editLabel="Edit" doneLabel="Done" />
          <Text size={12} tone="muted">{`Refreshes: ${refreshes}`}</Text>
          {items.length < 3 && (
            <Button
              size="sm"
              variant="ghost"
              onPress={() =>
                setItems([
                  { id: 'wifi', title: 'Wi-Fi', icon: 'share', badge: 'Connected' },
                  { id: 'display', title: 'Display & Glass', icon: 'sparkles', badge: '120 Hz' },
                  { id: 'security', title: 'Privacy & Keys', icon: 'settings', badge: 2 },
                ])
              }
            >
              Restore
            </Button>
          )}
        </HStack>
        <List
          listStyle="insetGrouped"
          refreshLabel="Pull / Reload list"
          onRefresh={() => setRefreshes((n) => n + 1)}
        >
          {items.map((item) => (
            <ListRow
              key={item.id}
              icon={item.icon}
              badge={item.badge}
              accessory={selectedId === item.id ? 'checkmark' : 'disclosure'}
              isSelected={selectedId === item.id}
              onSelect={() => setSelectedId(item.id)}
              onDelete={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
            >
              <Text size={13.5} weight={500}>
                {item.title}
              </Text>
            </ListRow>
          ))}
        </List>
      </VStack>
    </EditModeProvider>
  );
}

function ValueNavigationDemo() {
  return (
    <NavigationStack
      navigationTitle="Settings"
      resolveDestination={(val) => ({
        title: String(val),
        render: () => (
          <VStack spacing={8}>
            <Text size={14} weight={600}>{`Value Route: ${String(val)}`}</Text>
            <Text size={12.5} tone="muted">
              Resolved dynamically from NavigationLink(value) via resolveDestination.
            </Text>
          </VStack>
        ),
      })}
    >
      <VStack spacing={8}>
        <NavigationLink value="Appearance" icon="sun" badge="Mizu">
          Appearance
        </NavigationLink>
        <NavigationLink value="Shaders" icon="sparkles" badge="WGSL">
          Liquid Glass Shaders
        </NavigationLink>
      </VStack>
    </NavigationStack>
  );
}

export const spatialKitCategory: Category = {
  id: 'spatial-kit',
  title: 'Spatial & Adaptive Kit',
  specimens: [
    {
      name: 'GlassEffectContainer & ConcentricRectangle',
      description:
        'Coordinates grouped Liquid Glass surfaces and concentric superellipse nesting across renderers.',
      wide: true,
      render: () => (
        <GlassEffectContainer spacing={12} ambientTint="accent" paddingPx={14}>
          <Glass interactive paddingPx={12} radiusPx={14}>
            <Text size={13} weight={600}>
              Interactive Glass
            </Text>
          </Glass>
          <ConcentricRectangle
            inset={8}
            width={164}
            height={48}
            fill={colorToken('surfaceSecondary')}
            stroke={colorToken('borderSubtle')}
            strokeWidth={1}
            style={{
              layout: { display: 'flex', alignItems: 'center', justifyContent: 'center' },
            }}
          >
            <Text size={12.5} weight={500}>
              ConcentricRectangle
            </Text>
          </ConcentricRectangle>
        </GlassEffectContainer>
      ),
    },
    {
      name: 'PopoverTip',
      description: 'Anchored onboarding tip popover composing Popover, PopoverArrow, and TipView.',
      render: () => <PopoverTipDemo />,
    },
    {
      name: 'SymbolView',
      description:
        'Animated symbolic icon wrapper with rendering modes and reducedMotion-safe effects.',
      render: () => <SymbolEffectsDemo />,
    },
    {
      name: 'Picker (Palette Style)',
      description: 'Compact icon-and-label palette selector backed by ToggleButtonGroup.',
      render: () => (
        <Picker
          label="Canvas Tool"
          pickerStyle="palette"
          defaultSelection="select"
          options={[
            { value: 'select', label: 'Select', icon: 'sparkles' },
            { value: 'edit', label: 'Edit', icon: 'wrench' },
            { value: 'share', label: 'Share', icon: 'share' },
          ]}
        />
      ),
    },
    {
      name: 'List (Refreshable + EditMode + Accessories)',
      description:
        'InsetGrouped List with refresh bar, leading icons, badges, disclosure/checkmark accessories, and EditButton deletion.',
      wide: true,
      render: () => <InteractiveListDemo />,
    },
    {
      name: 'NavigationStack (Value Routing)',
      description:
        'Value-based NavigationLink routing resolved through NavigationStack.resolveDestination.',
      wide: true,
      render: () => <ValueNavigationDemo />,
    },
  ],
};
