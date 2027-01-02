/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  LiquidGlassMaterial,
  pct,
  px,
  rgba,
  SolidMaterial,
} from '@kgx/ir';
import { Badge, Box, KgxIcon, Pressable, Row, Stack, Text, type SemanticIconName } from '@kgx/ui';
import { ActionPill } from './action-pill.js';
import { CompositedAppIcon, hexColor } from './composited-icon.js';
import type { InstallProgressEvent, StoreApp, StoreSection } from './types.js';

export interface DiscoverViewProps {
  readonly section: Exclude<StoreSection, 'updates' | 'installed'>;
  readonly query: string;
  readonly apps: readonly StoreApp[];
  readonly searchResults: readonly StoreApp[];
  readonly progressByApp: Readonly<Record<string, InstallProgressEvent>>;
  readonly onSelectApp: (appId: string) => void;
  readonly onInstall: (app: StoreApp) => void;
  readonly onUpdate: (app: StoreApp) => void;
  readonly onOpen: (app: StoreApp) => void;
  readonly onCancel: (appId: string) => void;
}

const CATEGORIES: readonly {
  readonly id: string;
  readonly label: string;
  readonly icon: SemanticIconName;
  readonly tone: readonly [string, string];
}[] = [
  { id: 'Graphics', label: 'Graphics & Design', icon: 'palette', tone: ['#ec4899', '#8b5cf6'] },
  { id: 'Audio', label: 'Music & Audio', icon: 'music', tone: ['#f97316', '#ef4444'] },
  { id: 'Game', label: 'Games & Proton', icon: 'play', tone: ['#2563eb', '#06b6d4'] },
  { id: 'Development', label: 'Developer Tools', icon: 'terminal', tone: ['#0284c7', '#4f46e5'] },
  { id: 'Network', label: 'Internet & Social', icon: 'globe', tone: ['#16a34a', '#0ea5e9'] },
  { id: 'Video', label: 'Video & Streaming', icon: 'film', tone: ['#475569', '#1e293b'] },
];

function HeroCard({
  app,
  progress,
  onSelect,
  onInstall,
  onUpdate,
  onOpen,
  onCancel,
}: {
  readonly app: StoreApp;
  readonly progress?: InstallProgressEvent;
  readonly onSelect: () => void;
  readonly onInstall: () => void;
  readonly onUpdate: () => void;
  readonly onOpen: () => void;
  readonly onCancel: () => void;
}): React.ReactElement {
  const [g0, g1] = app.hero?.gradient ?? app.iconTone ?? ['#1d4ed8', '#0ea5e9'];
  return (
    <Box
      style={{
        layout: {
          flexGrow: 1,
          minWidth: px(280),
          minHeight: px(208),
          padding: insets(18),
          display: 'flex',
          direction: 'column',
          justifyContent: 'between',
          gap: px(12),
        },
        corners: corners(18, 'superellipse'),
        glassRim: { preset: 'card' },
        material: new GradientMaterial(
          [
            { offset: 0, color: hexColor(g0) },
            { offset: 1, color: hexColor(g1) },
          ],
          140,
        ),
        shadows: [{ offsetX: 0, offsetY: 12, blurRadius: 30, color: rgba(0, 0, 0, 0.28) }],
      }}
    >
      <Pressable ariaLabel={`Inspect ${app.name}`} onActivate={onSelect}>
        <Stack gapPx={5}>
          <Text
            size={10}
            weight={700}
            style={{ typography: { color: rgba(255, 255, 255, 0.78), letterSpacing: 0.9 } }}
          >
            {app.hero?.eyebrow ?? app.compatibilityLabel.toUpperCase()}
          </Text>
          <Text
            size={18}
            weight={700}
            style={{ typography: { color: rgba(255, 255, 255, 1), lineHeight: 1.25 } }}
          >
            {app.hero?.headline ?? app.name}
          </Text>
          <Text size={12} style={{ typography: { color: rgba(255, 255, 255, 0.84) } }}>
            {app.subtitle}
          </Text>
        </Stack>
      </Pressable>

      <Row
        justify="between"
        align="center"
        gapPx={10}
        style={{
          layout: { padding: insets(10, 12) },
          corners: corners(12, 'superellipse'),
          material: new LiquidGlassMaterial({ blurRadius: 18, refractionStrength: 10 }),
        }}
      >
        <Pressable
          ariaLabel={`Open details for ${app.name}`}
          onActivate={onSelect}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(10),
              minWidth: px(0),
              flexGrow: 1,
            },
          }}
        >
          <CompositedAppIcon app={app} size={40} />
          <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
            <Text
              size={13}
              weight={600}
              style={{ typography: { color: rgba(255, 255, 255, 1), truncate: true } }}
            >
              {app.name}
            </Text>
            <Text
              size={11}
              style={{ typography: { color: rgba(255, 255, 255, 0.78), truncate: true } }}
            >
              {app.compatibilityLabel}
            </Text>
          </Stack>
        </Pressable>
        <ActionPill
          app={app}
          progress={progress}
          onGet={onInstall}
          onUpdate={onUpdate}
          onOpen={onOpen}
          onCancel={onCancel}
        />
      </Row>
    </Box>
  );
}

export function AppCardRow({
  app,
  progress,
  onSelect,
  onInstall,
  onUpdate,
  onOpen,
  onCancel,
}: {
  readonly app: StoreApp;
  readonly progress?: InstallProgressEvent;
  readonly onSelect: () => void;
  readonly onInstall: () => void;
  readonly onUpdate: () => void;
  readonly onOpen: () => void;
  readonly onCancel: () => void;
}): React.ReactElement {
  return (
    <Box
      style={{
        layout: {
          padding: insets(10, 12),
          minWidth: px(270),
          flexGrow: 1,
        },
        corners: corners(14, 'superellipse'),
        material: new SolidMaterial(colorToken('surfaceElevated')),
        border: { width: 1, style: 'solid', color: colorToken('border') },
      }}
    >
      <Row justify="between" align="center" gapPx={12}>
        <Pressable
          ariaLabel={`View ${app.name}`}
          onActivate={onSelect}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(12),
              minWidth: px(0),
              flexGrow: 1,
            },
          }}
        >
          <CompositedAppIcon app={app} size={48} />
          <Stack gapPx={2} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
            <Row align="center" gapPx={6}>
              <Text size={13} weight={600} style={{ typography: { truncate: true } }}>
                {app.name}
              </Text>
              {app.verified && (
                <KgxIcon name="shield-check" size={12} color={colorToken('accent')} />
              )}
            </Row>
            <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
              {app.subtitle}
            </Text>
            <Row align="center" gapPx={6}>
              <Badge size="sm" variant="soft">
                {app.compatibilityLabel}
              </Badge>
              <Text size={11} tone="secondary">
                ★ {app.rating.toFixed(1)}
              </Text>
            </Row>
          </Stack>
        </Pressable>
        <ActionPill
          app={app}
          progress={progress}
          onGet={onInstall}
          onUpdate={onUpdate}
          onOpen={onOpen}
          onCancel={onCancel}
        />
      </Row>
    </Box>
  );
}

export function DiscoverView({
  section,
  query,
  apps,
  searchResults,
  progressByApp,
  onSelectApp,
  onInstall,
  onUpdate,
  onOpen,
  onCancel,
}: DiscoverViewProps): React.ReactElement {
  const [selectedCategory, setSelectedCategory] = React.useState<string | null>(null);

  const renderRow = (app: StoreApp): React.ReactElement => (
    <AppCardRow
      key={app.id}
      app={app}
      progress={progressByApp[app.id]}
      onSelect={() => onSelectApp(app.id)}
      onInstall={() => onInstall(app)}
      onUpdate={() => onUpdate(app)}
      onOpen={() => onOpen(app)}
      onCancel={() => onCancel(app.id)}
    />
  );

  if (query.trim()) {
    return (
      <Stack gapPx={14} style={{ layout: { width: pct(100) } }}>
        <Text size={18} weight={700}>
          Results for “{query.trim()}”
        </Text>
        {searchResults.length === 0 ? (
          <Text size={13} tone="secondary">
            No matching apps or recipes found. Try searching Flathub names (Blender, OBS, Steam,
            Chrome) or Windows recipes (Photoshop, FL Studio, Ableton).
          </Text>
        ) : (
          <Row gapPx={10} wrap>
            {searchResults.map(renderRow)}
          </Row>
        )}
      </Stack>
    );
  }

  if (section === 'categories') {
    const filtered = selectedCategory
      ? apps.filter((a) =>
          a.categories.some((c) => c.toLowerCase() === selectedCategory.toLowerCase()),
        )
      : apps;
    return (
      <Stack gapPx={16} style={{ layout: { width: pct(100) } }}>
        <Text size={20} weight={700}>
          Categories
        </Text>
        <Row gapPx={10} wrap>
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <Pressable
                key={cat.id}
                onActivate={() => setSelectedCategory(active ? null : cat.id)}
                style={{
                  layout: { padding: insets(12, 16), minWidth: px(165) },
                  corners: corners(14, 'superellipse'),
                  material: active
                    ? new GradientMaterial(
                        [
                          { offset: 0, color: hexColor(cat.tone[0]) },
                          { offset: 1, color: hexColor(cat.tone[1]) },
                        ],
                        145,
                      )
                    : new SolidMaterial(colorToken('surfaceElevated')),
                  border: {
                    width: 1,
                    style: 'solid',
                    color: colorToken(active ? 'accent' : 'border'),
                  },
                }}
              >
                <Row align="center" gapPx={10}>
                  <KgxIcon
                    name={cat.icon}
                    size={16}
                    color={active ? rgba(255, 255, 255, 1) : colorToken('accent')}
                  />
                  <Text
                    size={13}
                    weight={600}
                    style={active ? { typography: { color: rgba(255, 255, 255, 1) } } : undefined}
                  >
                    {cat.label}
                  </Text>
                </Row>
              </Pressable>
            );
          })}
        </Row>
        <Stack gapPx={8}>
          <Text size={15} weight={600}>
            {selectedCategory ? `${selectedCategory} Apps` : 'All Apps & Recipes'}
          </Text>
          <Row gapPx={10} wrap>
            {filtered.map(renderRow)}
          </Row>
        </Stack>
      </Stack>
    );
  }

  if (section !== 'discover') {
    const titled: Record<typeof section, string> = {
      create: 'Create',
      work: 'Work',
      play: 'Play',
      develop: 'Develop',
    };
    const filtered = apps.filter(
      (a) =>
        a.section === section ||
        a.categories.some((c) => c.toLowerCase() === section.toLowerCase()),
    );
    return (
      <Stack gapPx={16} style={{ layout: { width: pct(100) } }}>
        <Stack gapPx={2}>
          <Text size={22} weight={700}>
            {titled[section]}
          </Text>
          <Text size={12} tone="secondary">
            Curated native Linux apps, per-user Flatpaks, and zero-friction Wine/Proton recipes.
          </Text>
        </Stack>
        <Row gapPx={10} wrap>
          {filtered.map(renderRow)}
        </Row>
      </Stack>
    );
  }

  const heroes = apps.filter((a) => a.hero !== undefined);
  const creators = apps.filter((a) => a.collection === 'essential-creators');
  const gaming = apps.filter((a) => a.collection === 'gaming-ready');
  const winClassics = apps.filter((a) => a.collection === 'windows-classics');
  const originals = apps.filter((a) => a.collection === 'yuzu-originals');

  return (
    <Stack gapPx={22} style={{ layout: { width: pct(100) } }}>
      <Row gapPx={14} wrap>
        {heroes.map((app) => (
          <HeroCard
            key={app.id}
            app={app}
            progress={progressByApp[app.id]}
            onSelect={() => onSelectApp(app.id)}
            onInstall={() => onInstall(app)}
            onUpdate={() => onUpdate(app)}
            onOpen={() => onOpen(app)}
            onCancel={() => onCancel(app.id)}
          />
        ))}
      </Row>

      <Stack gapPx={10}>
        <Text size={17} weight={700}>
          Essential Creators
        </Text>
        <Row gapPx={10} wrap>
          {creators.map(renderRow)}
        </Row>
      </Stack>

      <Stack gapPx={10}>
        <Text size={17} weight={700}>
          Gaming Ready · Steam & GE-Proton
        </Text>
        <Row gapPx={10} wrap>
          {gaming.map(renderRow)}
        </Row>
      </Stack>

      <Stack gapPx={10}>
        <Text size={17} weight={700}>
          Windows Classics · Curated Recipes
        </Text>
        <Row gapPx={10} wrap>
          {winClassics.map(renderRow)}
        </Row>
      </Stack>

      {originals.length > 0 && (
        <Stack gapPx={10}>
          <Text size={17} weight={700}>
            YuzuOS Originals · Signed Repository
          </Text>
          <Row gapPx={10} wrap>
            {originals.map(renderRow)}
          </Row>
        </Stack>
      )}
    </Stack>
  );
}
