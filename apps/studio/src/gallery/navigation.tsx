/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import {
  KgxDisclosure,
  KgxTabs,
  KgxTabsView,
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
import { fileSpecimens } from './files.js';
import { mobileSpecimens } from './mobile.js';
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
    ...mobileSpecimens,
    ...fileSpecimens,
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
        <KgxTabs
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
        <KgxTabsView defaultSelectedKey="one">
          <KgxTabsView.ListContainer>
            <KgxTabsView.List aria-label="Pages">
              <KgxTabsView.Tab id="one">One</KgxTabsView.Tab>
              <KgxTabsView.Tab id="two">Two</KgxTabsView.Tab>
              <KgxTabsView.Indicator />
            </KgxTabsView.List>
          </KgxTabsView.ListContainer>
          <KgxTabsView.Panel id="one">
            <Text>First page</Text>
          </KgxTabsView.Panel>
          <KgxTabsView.Panel id="two">
            <Text>Second page</Text>
          </KgxTabsView.Panel>
        </KgxTabsView>
      ),
    },
    {
      name: 'Disclosure',
      render: () => (
        <KgxDisclosure summary="Advanced" defaultOpen>
          <Text tone="secondary">Hidden until opened.</Text>
        </KgxDisclosure>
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
