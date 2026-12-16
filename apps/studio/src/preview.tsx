/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * The previewed scene: dedicated page per @kgx/ui component, organized by category.
 * Split into sidebar and detail views so Studio mounts a single NavigationSplitView
 * and both the DOM and WASM detail renderers share the exact same navigation state.
 */

import { LayoutGrid } from 'lucide-react';
import {
  Box,
  Breadcrumbs,
  Button,
  Chip,
  Grid,
  Heading,
  KgxCard,
  KgxIcon,
  List,
  ListRow,
  NavigationSplitView,
  Route,
  RouterProvider,
  Routes,
  Row,
  ScrollArea,
  SearchField,
  Separator,
  Stack,
  Text,
} from '@kgx/ui';
import {
  SolidMaterial,
  colorToken,
  corners,
  insets,
  pct,
  px,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import type { Category } from './gallery/index.js';
import {
  OVERVIEW,
  usePreviewNavigation,
  type IndexedSpecimen,
  type PreviewNavigationState,
  type Variant,
} from './navigation.js';
import { STUDIO_ROUTES } from './routes.js';

export { usePreviewNavigation, type IndexedSpecimen, type PreviewNavigationState, type Variant };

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

      <Box style={{ layout: { width: pct(100) } }}>{specimen.render()}</Box>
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

function sidebarRowStyle(selected: boolean): UiStyleSpec {
  return {
    layout: { padding: insets(6, 10) },
    material: new SolidMaterial(selected ? colorToken('selectionHighlight') : transparentColor),
    corners: corners(10, 'superellipse', 1.4),
    states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
  };
}

export function PreviewSidebarSearch({ nav }: { readonly nav: PreviewNavigationState }) {
  return (
    <SearchField
      size="sm"
      placeholder="Filter components..."
      value={nav.query}
      onChange={nav.setQuery}
    />
  );
}

export function PreviewSidebar({ nav }: { readonly nav: PreviewNavigationState }) {
  return (
    <Stack gapPx={14} style={{ layout: { width: pct(100) } }}>
      <List listStyle="sidebar">
        <ListRow
          isSelected={nav.selectedKey === OVERVIEW}
          badge={nav.flat.length}
          onSelect={() => nav.selectKey(OVERVIEW)}
          style={sidebarRowStyle(nav.selectedKey === OVERVIEW)}
        >
          <Text size={13} weight={nav.selectedKey === OVERVIEW ? 600 : 500} tone="primary">
            All categories grid
          </Text>
        </ListRow>
      </List>

      {nav.visibleCategories.map((category) => (
        <Stack key={category.id} gapPx={4}>
          <Text
            size={11.5}
            weight={600}
            tone="muted"
            style={{ layout: { padding: insets(2, 10) } }}
          >
            {category.title}
          </Text>
          <List listStyle="sidebar">
            {category.specimens.map((specimen) => {
              const key = `${category.id}::${specimen.name}`;
              const selected = nav.selectedKey === key;
              return (
                <ListRow
                  key={key}
                  isSelected={selected}
                  onSelect={() => nav.selectKey(key)}
                  style={sidebarRowStyle(selected)}
                >
                  <Text size={13} weight={selected ? 600 : 500} tone="primary">
                    {specimen.name}
                  </Text>
                </ListRow>
              );
            })}
          </List>
        </Stack>
      ))}
    </Stack>
  );
}

function RouteNotFound({
  pathname,
  onGoHome,
}: {
  readonly pathname: string;
  readonly onGoHome: () => void;
}) {
  return (
    <Stack gapPx={12} align="start">
      <Heading level={2} size={18}>
        Route not found
      </Heading>
      <Text size={13} tone="muted">
        {`No component or category matched "${pathname}".`}
      </Text>
      <Button size="sm" variant="primary" onPress={onGoHome}>
        Open Studio Home
      </Button>
    </Stack>
  );
}

export function PreviewDetail({ nav }: { readonly nav: PreviewNavigationState }) {
  const firstEntry = nav.flat[0];
  const categoryList =
    nav.activeCatId === OVERVIEW
      ? nav.allCategories
      : nav.allCategories.filter((c) => c.id === nav.activeCatId);

  const overviewElement = (
    <>
      {categoryList.length > 0 ? (
        categoryList.map((category) => (
          <OverviewSection key={category.id} category={category} onSelect={nav.selectKey} />
        ))
      ) : (
        <RouteNotFound pathname={nav.pathname} onGoHome={nav.goHome} />
      )}
    </>
  );

  const specimenElement = nav.activeEntry ? (
    <SpecimenPage
      entry={nav.activeEntry}
      index={nav.activeIndex}
      total={nav.flat.length}
      onShowOverview={() => nav.showCategoryOverview(nav.activeEntry!.category.id)}
      onNavigate={nav.navigateBy}
    />
  ) : (
    <RouteNotFound pathname={nav.pathname} onGoHome={nav.goHome} />
  );

  const homeElement = firstEntry ? (
    <SpecimenPage
      entry={firstEntry}
      index={0}
      total={nav.flat.length}
      onShowOverview={() => nav.showCategoryOverview(firstEntry.category.id)}
      onNavigate={nav.navigateBy}
    />
  ) : (
    overviewElement
  );

  return (
    <RouterProvider router={nav.router}>
      <Box style={backdrop}>
        <ScrollArea style={{ layout: { height: pct(100), width: pct(100) } }}>
          <Stack gapPx={24} style={{ layout: { padding: insets(24, 28) } }}>
            <Routes fallback={<RouteNotFound pathname={nav.pathname} onGoHome={nav.goHome} />}>
              <Route path={STUDIO_ROUTES.home} element={homeElement} />
              <Route path={STUDIO_ROUTES.overview} element={overviewElement} />
              <Route path={STUDIO_ROUTES.category} element={overviewElement} />
              <Route path={STUDIO_ROUTES.component} element={specimenElement} />
            </Routes>
          </Stack>
        </ScrollArea>
      </Box>
    </RouterProvider>
  );
}

export function Preview({ name, variant }: { readonly name: string; readonly variant: Variant }) {
  const nav = usePreviewNavigation(name, variant);
  return (
    <NavigationSplitView
      sidebarWidth={256}
      minHeight={0}
      detailPadding={0}
      style={{ layout: { width: pct(100), height: pct(100), minHeight: px(0) } }}
      sidebarHeader={<PreviewSidebarSearch nav={nav} />}
      sidebar={<PreviewSidebar nav={nav} />}
      detail={<PreviewDetail nav={nav} />}
    />
  );
}
