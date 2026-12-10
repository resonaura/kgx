/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * The previewed scene: every @kgx/ui component, grouped by category. Built only from library
 * components, so the DOM renderer and the KazumiGX engine (WASM) draw the same tree.
 */

import { useState } from 'react';
import {
  Grid,
  HausCard,
  Heading,
  ScrollArea,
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
} from '@kgx/ui';
import { SolidMaterial, colorToken, insets, pct, px, type UiStyleSpec } from '@kgx/ir';
import { categories, type Category } from './gallery/index.js';

export type Variant = 'plain' | 'glass' | 'filled';

const ALL = 'all';

const backdrop: UiStyleSpec = {
  layout: { width: pct(100), height: pct(100) },
  material: new SolidMaterial(colorToken('canvas')),
  typography: { fontFamily: 'sans', color: colorToken('textPrimary') },
};

function Specimens({ category }: { readonly category: Category }) {
  const cards = category.specimens.map((specimen) => (
    <HausCard
      key={specimen.name}
      title={specimen.name}
      subtitle={specimen.contract ? `contract: ${specimen.contract}` : 'tokens only'}
    >
      {specimen.render()}
    </HausCard>
  ));
  const narrow = cards.filter((_, i) => !category.specimens[i]?.wide);
  const wide = cards.filter((_, i) => category.specimens[i]?.wide);
  return (
    <Stack gapPx={12}>
      <Grid gapPx={12} style={{ layout: { gridMinColumnWidth: px(280) } }}>
        {narrow}
      </Grid>
      {wide}
    </Stack>
  );
}

function Section({ category }: { readonly category: Category }) {
  return (
    <Stack gapPx={12}>
      <Heading level={2} size={18}>
        {category.title}
      </Heading>
      <Specimens category={category} />
    </Stack>
  );
}

export function Preview({ name, variant }: { readonly name: string; readonly variant: Variant }) {
  const all = categories(variant);
  const [selected, setSelected] = useState(ALL);
  const shown = selected === ALL ? all : all.filter(({ id }) => id === selected);
  const count = all.reduce((sum, { specimens }) => sum + specimens.length, 0);
  return (
    <SidebarProvider defaultOpen style={backdrop}>
      <Sidebar
        collapsible="none"
        aria-label="Categories"
        value={selected}
        onValueChange={setSelected}
      >
        <SidebarContent>
          <SidebarSection>
            <SidebarGroupLabel>{name}</SidebarGroupLabel>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton value={ALL}>All components</SidebarMenuButton>
                <SidebarMenuBadge>{count}</SidebarMenuBadge>
              </SidebarMenuItem>
              {all.map((category) => (
                <SidebarMenuItem key={category.id}>
                  <SidebarMenuButton value={category.id}>{category.title}</SidebarMenuButton>
                  <SidebarMenuBadge>{category.specimens.length}</SidebarMenuBadge>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarSection>
        </SidebarContent>
      </Sidebar>
      <SidebarInset>
        <ScrollArea style={{ layout: { height: pct(100) } }}>
          <Stack gapPx={28} style={{ layout: { padding: insets(20) } }}>
            {shown.map((category) => (
              <Section key={category.id} category={category} />
            ))}
          </Stack>
        </ScrollArea>
      </SidebarInset>
    </SidebarProvider>
  );
}
