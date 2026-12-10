/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import {
  HausDisclosure,
  HausTabs,
  HausTabsView,
  Sidebar,
  SidebarContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSection,
  SidebarSeparator,
  TabBar,
  Text,
} from '@kgx/ui';
import type { Category } from './types.js';

const tabs = [
  { value: 'home', label: 'Home' },
  { value: 'rooms', label: 'Rooms' },
  { value: 'scenes', label: 'Scenes' },
];

export const navigation: Category = {
  id: 'navigation',
  title: 'Navigation',
  specimens: [
    {
      name: 'TabBar',
      contract: 'tabs',
      render: () => <TabBar aria-label="Sections" items={tabs} defaultValue="rooms" />,
    },
    {
      name: 'Tabs',
      contract: 'tabs',
      wide: true,
      render: () => (
        <HausTabs
          aria-label="Settings"
          defaultSelectedKey="general"
          items={[
            { key: 'general', label: 'General', content: <Text>General settings</Text> },
            { key: 'privacy', label: 'Privacy', content: <Text>Privacy settings</Text> },
            { key: 'about', label: 'About', content: <Text>About</Text> },
          ]}
        />
      ),
    },
    {
      name: 'TabsView',
      contract: 'tabs',
      wide: true,
      render: () => (
        <HausTabsView defaultSelectedKey="one">
          <HausTabsView.ListContainer>
            <HausTabsView.List aria-label="Pages">
              <HausTabsView.Tab id="one">One</HausTabsView.Tab>
              <HausTabsView.Tab id="two">Two</HausTabsView.Tab>
              <HausTabsView.Indicator />
            </HausTabsView.List>
          </HausTabsView.ListContainer>
          <HausTabsView.Panel id="one">
            <Text>First page</Text>
          </HausTabsView.Panel>
          <HausTabsView.Panel id="two">
            <Text>Second page</Text>
          </HausTabsView.Panel>
        </HausTabsView>
      ),
    },
    {
      name: 'Disclosure',
      render: () => (
        <HausDisclosure summary="Advanced" defaultOpen>
          <Text tone="secondary">Hidden until opened.</Text>
        </HausDisclosure>
      ),
    },
    {
      name: 'Sidebar',
      contract: 'sidebar',
      wide: true,
      render: () => (
        <SidebarProvider defaultOpen>
          <Sidebar collapsible="none" aria-label="Places" defaultValue="home">
            <SidebarContent>
              <SidebarSection>
                <SidebarGroupLabel>Places</SidebarGroupLabel>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton value="home">Home</SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton value="rooms">Rooms</SidebarMenuButton>
                    <SidebarMenuBadge>4</SidebarMenuBadge>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarSection>
              <SidebarSeparator />
            </SidebarContent>
          </Sidebar>
        </SidebarProvider>
      ),
    },
  ],
};
