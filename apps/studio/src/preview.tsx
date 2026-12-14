/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * The previewed scene: dedicated page per @kgx/ui component, organized by category.
 * Built only from library components so the DOM and WASM renderers draw the same tree.
 */

import { useMemo, useState } from 'react';
import { LayoutGrid } from 'lucide-react';
import {
  Box,
  Breadcrumbs,
  Button,
  Card,
  Chip,
  Grid,
  Heading,
  KgxCard,
  KgxIcon,
  Row,
  ScrollArea,
  SearchField,
  Separator,
  Sidebar,
  SidebarContent,
  SidebarGroupLabel,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSection,
  Stack,
  Text,
} from '@kgx/ui';
import { SolidMaterial, colorToken, corners, insets, pct, px, type UiStyleSpec } from '@kgx/ir';
import { categories, type Category, type Specimen } from './gallery/index.js';

export type Variant = 'plain' | 'glass' | 'filled';

const OVERVIEW = 'overview';

interface IndexedSpecimen {
  readonly key: string;
  readonly category: Category;
  readonly specimen: Specimen;
}

const backdrop: UiStyleSpec = {
  layout: { width: pct(100), height: pct(100) },
  material: new SolidMaterial(colorToken('canvas')),
  typography: { fontFamily: 'sans', color: colorToken('textPrimary') },
};

function SpecimenPage({
  entry,
  index,
  total,
  onNavigate,
  onShowOverview,
}: {
  readonly entry: IndexedSpecimen;
  readonly index: number;
  readonly total: number;
  readonly onNavigate: (delta: -1 | 1) => void;
  readonly onShowOverview: () => void;
}) {
  const { category, specimen } = entry;
  return (
    <Stack gapPx={20} style={{ layout: { width: pct(100), maxWidth: px(980) } }}>
      <Row justify="between" align="center" gapPx={12} wrap style={{ layout: { width: pct(100) } }}>
        <Breadcrumbs>
          <Breadcrumbs.Item onPress={onShowOverview}>{category.title}</Breadcrumbs.Item>
          <Breadcrumbs.Item isCurrent>{specimen.name}</Breadcrumbs.Item>
        </Breadcrumbs>
        <Row gapPx={8} align="center">
          <Button
            size="sm"
            variant="outline"
            icon={<KgxIcon icon={LayoutGrid} size={13} />}
            onPress={onShowOverview}
          >
            Category Grid
          </Button>
          <Button
            size="sm"
            variant="outline"
            isIconOnly
            isDisabled={index <= 0}
            aria-label="Previous component"
            onPress={() => onNavigate(-1)}
          >
            <KgxIcon name="chevron-left" size={14} />
          </Button>
          <Text mono size={12} tone="muted">{`${index + 1} / ${total}`}</Text>
          <Button
            size="sm"
            variant="outline"
            isIconOnly
            isDisabled={index >= total - 1}
            aria-label="Next component"
            onPress={() => onNavigate(1)}
          >
            <KgxIcon name="chevron-right" size={14} />
          </Button>
        </Row>
      </Row>

      <Stack gapPx={8}>
        <Row gapPx={10} align="center" wrap>
          <Heading level={1} size={24}>
            {specimen.name}
          </Heading>
          <Chip size="sm" variant="soft" color={specimen.contract ? 'accent' : 'default'}>
            {specimen.contract ? `contract: ${specimen.contract}` : 'theme tokens'}
          </Chip>
        </Row>
        {specimen.description && (
          <Text size={14} tone="secondary">
            {specimen.description}
          </Text>
        )}
      </Stack>

      <Separator />

      <Card
        variant="plain"
        paddingPx={24}
        radiusPx={16}
        style={{
          layout: { width: pct(100), minHeight: px(220) },
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
          corners: corners(16),
        }}
      >
        <Box style={{ layout: { width: pct(100) } }}>{specimen.render()}</Box>
      </Card>
    </Stack>
  );
}

function OverviewSection({
  category,
  onSelect,
}: {
  readonly category: Category;
  readonly onSelect: (key: string) => void;
}) {
  return (
    <Stack gapPx={12}>
      <Heading level={2} size={18}>
        {category.title}
      </Heading>
      <Grid gapPx={14} style={{ layout: { gridMinColumnWidth: px(280) } }}>
        {category.specimens.map((specimen) => {
          const key = `${category.id}::${specimen.name}`;
          return (
            <KgxCard
              key={key}
              title={specimen.name}
              subtitle={specimen.contract ? `contract: ${specimen.contract}` : 'theme tokens'}
            >
              <Stack gapPx={12}>
                {specimen.render()}
                <Row justify="end">
                  <Button size="sm" variant="ghost" onPress={() => onSelect(key)}>
                    Open page
                  </Button>
                </Row>
              </Stack>
            </KgxCard>
          );
        })}
      </Grid>
    </Stack>
  );
}

export function Preview({ name, variant }: { readonly name: string; readonly variant: Variant }) {
  const allCategories = categories(variant);
  const [query, setQuery] = useState('');
  const [activeCatId, setActiveCatId] = useState<string>(allCategories[0]?.id ?? OVERVIEW);

  const flat = useMemo<readonly IndexedSpecimen[]>(
    () =>
      allCategories.flatMap((category) =>
        category.specimens.map((specimen) => ({
          key: `${category.id}::${specimen.name}`,
          category,
          specimen,
        })),
      ),
    [allCategories],
  );

  const defaultKey = flat[0]?.key ?? OVERVIEW;
  const [selectedKey, setSelectedKey] = useState<string>(defaultKey);

  const normalizedQuery = query.trim().toLowerCase();
  const visibleCategories = useMemo(() => {
    if (!normalizedQuery) return allCategories;
    return allCategories
      .map((cat) => ({
        ...cat,
        specimens: cat.specimens.filter(
          (s) =>
            s.name.toLowerCase().includes(normalizedQuery) ||
            cat.title.toLowerCase().includes(normalizedQuery),
        ),
      }))
      .filter((cat) => cat.specimens.length > 0);
  }, [allCategories, normalizedQuery]);

  const activeIndex = flat.findIndex((entry) => entry.key === selectedKey);
  const activeEntry = activeIndex >= 0 ? flat[activeIndex] : undefined;

  return (
    <SidebarProvider defaultOpen style={backdrop}>
      <Sidebar
        collapsible="none"
        aria-label="Components"
        value={selectedKey}
        onValueChange={(next) => {
          setSelectedKey(next);
          const match = flat.find((f) => f.key === next);
          if (match) setActiveCatId(match.category.id);
        }}
      >
        <SidebarContent>
          <SidebarSection>
            <SidebarGroupLabel>{name}</SidebarGroupLabel>
            <Box style={{ layout: { padding: insets(0, 6, 8, 6) } }}>
              <SearchField
                size="sm"
                placeholder="Filter components..."
                value={query}
                onChange={setQuery}
              />
            </Box>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton value={OVERVIEW}>All categories grid</SidebarMenuButton>
                <SidebarMenuBadge>{flat.length}</SidebarMenuBadge>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarSection>

          {visibleCategories.map((category) => (
            <SidebarSection key={category.id}>
              <SidebarGroupLabel>{category.title}</SidebarGroupLabel>
              <SidebarMenu>
                {category.specimens.map((specimen) => {
                  const key = `${category.id}::${specimen.name}`;
                  return (
                    <SidebarMenuItem key={key}>
                      <SidebarMenuButton value={key}>{specimen.name}</SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarSection>
          ))}
        </SidebarContent>
      </Sidebar>
      <SidebarInset>
        <ScrollArea style={{ layout: { height: pct(100) } }}>
          <Stack gapPx={24} style={{ layout: { padding: insets(24, 28) } }}>
            {selectedKey === OVERVIEW || !activeEntry ? (
              (activeCatId === OVERVIEW
                ? allCategories
                : allCategories.filter((c) => c.id === activeCatId)
              ).map((category) => (
                <OverviewSection
                  key={category.id}
                  category={category}
                  onSelect={(key) => setSelectedKey(key)}
                />
              ))
            ) : (
              <SpecimenPage
                entry={activeEntry}
                index={activeIndex}
                total={flat.length}
                onShowOverview={() => {
                  setActiveCatId(activeEntry.category.id);
                  setSelectedKey(OVERVIEW);
                }}
                onNavigate={(delta) => {
                  const next = flat[activeIndex + delta];
                  if (next) {
                    setActiveCatId(next.category.id);
                    setSelectedKey(next.key);
                  }
                }}
              />
            )}
          </Stack>
        </ScrollArea>
      </SidebarInset>
    </SidebarProvider>
  );
}
