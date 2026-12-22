/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  Accordion,
  AppLayout,
  AppLayoutMobileAside,
  Breadcrumbs,
  Button,
  createMemoryHistory,
  createRouter,
  Disclosure,
  DisclosureGroup,
  FloatingTOC,
  KgxIcon,
  Link,
  Navbar,
  NavigationList,
  Pagination,
  Route,
  RouterLink,
  RouterOutlet,
  RouterProvider,
  Routes,
  Row,
  Segment,
  Sidebar,
  SidebarGroupAction,
  SidebarGroupContent,
  Stack,
  Stepper,
  TabBar,
  Tabs,
  Text,
} from '@kgx/ui';
import type { Specimen } from '../../../studio/src/gallery/types.js';

const nothing = () => undefined;

const router = () =>
  createRouter({ history: createMemoryHistory({ initialEntries: ['/rooms/hall'] }) });

export const navigation: readonly Specimen[] = [
  {
    name: 'Accordion parts',
    render: () => (
      <Accordion defaultExpandedKeys={['net']}>
        {[
          ['net', 'Network'],
          ['time', 'Time'],
        ].map(([id, title]) => (
          <Accordion.Item key={id} id={id}>
            <Accordion.Heading>
              <Accordion.Trigger>
                {title}
                <Accordion.Indicator />
              </Accordion.Trigger>
            </Accordion.Heading>
            <Accordion.Panel>
              <Accordion.Body>What is inside of it.</Accordion.Body>
            </Accordion.Panel>
          </Accordion.Item>
        ))}
      </Accordion>
    ),
  },
  {
    name: 'Disclosure parts',
    render: () => (
      <DisclosureGroup allowsMultipleExpanded>
        <Disclosure defaultExpanded>
          <Disclosure.Heading>
            <Disclosure.Trigger>
              Advanced
              <Disclosure.Indicator />
            </Disclosure.Trigger>
          </Disclosure.Heading>
          <Disclosure.Content>
            <Disclosure.Body>For those who know.</Disclosure.Body>
          </Disclosure.Content>
        </Disclosure>
      </DisclosureGroup>
    ),
  },
  {
    name: 'Tabs with separators',
    render: () => (
      <Tabs defaultSelectedKey="day">
        <Tabs.ListContainer>
          <Tabs.List aria-label="Range">
            <Tabs.Tab id="day">
              Day
              <Tabs.Indicator />
            </Tabs.Tab>
            <Tabs.Tab id="week">
              <Tabs.Separator />
              Week
              <Tabs.Indicator />
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.ListContainer>
        <Tabs.Panel id="day">Today</Tabs.Panel>
        <Tabs.Panel id="week">This week</Tabs.Panel>
      </Tabs>
    ),
  },
  {
    name: 'Segment with separators',
    render: () => (
      <Segment defaultSelectedKey="on" aria-label="State">
        <Segment.Item id="on">On</Segment.Item>
        <Segment.Separator />
        <Segment.Item id="off">Off</Segment.Item>
      </Segment>
    ),
  },
  {
    name: 'Stepper parts',
    render: () => (
      <Stepper currentStep={1}>
        {['Find', 'Pair', 'Name'].map((title, index) => (
          <Stepper.Step key={title}>
            <Stepper.Indicator>
              <Stepper.Icon />
            </Stepper.Indicator>
            <Stepper.Content>
              <Stepper.Title>{title}</Stepper.Title>
              <Stepper.Description>Step {index + 1}</Stepper.Description>
            </Stepper.Content>
            <Stepper.Separator progress={index === 0 ? 100 : 0} />
          </Stepper.Step>
        ))}
      </Stepper>
    ),
  },
  {
    name: 'Navbar parts',
    render: () => (
      <Navbar defaultMenuOpen>
        <Navbar.Header>
          <Navbar.MenuToggle srLabel="Menu" />
          <Navbar.Brand>Home</Navbar.Brand>
          <Navbar.Separator />
          <Navbar.Content>
            <Navbar.Item>
              <Navbar.Label>Rooms</Navbar.Label>
            </Navbar.Item>
          </Navbar.Content>
          <Navbar.Spacer />
          <Button size="sm">Add</Button>
        </Navbar.Header>
        <Navbar.Menu>
          <Navbar.MenuItem isCurrent onPress={nothing}>
            Rooms
          </Navbar.MenuItem>
          <Navbar.MenuItem onPress={nothing}>Scenes</Navbar.MenuItem>
        </Navbar.Menu>
      </Navbar>
    ),
  },
  {
    name: 'Sidebar parts',
    render: () => (
      <Sidebar.Provider>
        <Sidebar>
          <Sidebar.Header>Home</Sidebar.Header>
          <Sidebar.Content>
            <Sidebar.MenuSection collapsible defaultOpen>
              <Sidebar.Menu>
                <Sidebar.MenuItem>
                  <Sidebar.MenuButton isActive>
                    <Sidebar.MenuIcon>
                      <KgxIcon name="home" size={14} />
                    </Sidebar.MenuIcon>
                    <Sidebar.MenuItemContent>
                      <Sidebar.MenuLabel>Rooms</Sidebar.MenuLabel>
                      <Sidebar.MenuChip>8</Sidebar.MenuChip>
                    </Sidebar.MenuItemContent>
                  </Sidebar.MenuButton>
                  <Sidebar.MenuActions>
                    <Sidebar.MenuAction aria-label="Add a room" onClick={nothing}>
                      <KgxIcon name="plus" size={12} />
                    </Sidebar.MenuAction>
                  </Sidebar.MenuActions>
                  <Sidebar.MenuSub>
                    <Sidebar.MenuSubItem>
                      <Sidebar.MenuSubButton isActive onClick={nothing}>
                        Hall
                      </Sidebar.MenuSubButton>
                    </Sidebar.MenuSubItem>
                  </Sidebar.MenuSub>
                </Sidebar.MenuItem>
              </Sidebar.Menu>
            </Sidebar.MenuSection>
          </Sidebar.Content>
          <Sidebar.Footer>
            <Text tone="muted">Version 3</Text>
          </Sidebar.Footer>
          <Sidebar.Rail />
        </Sidebar>
        <Sidebar.Inset>
          <Sidebar.Main>
            <Sidebar.Trigger aria-label="Sidebar" />
            <Text>The page</Text>
          </Sidebar.Main>
        </Sidebar.Inset>
      </Sidebar.Provider>
    ),
  },
  {
    name: 'Sidebar groups',
    render: () => (
      <Sidebar.Provider>
        <Row gapPx={8} align="center">
          <Text>Rooms</Text>
          <SidebarGroupAction aria-label="Add a room" onClick={nothing}>
            <KgxIcon name="plus" size={12} />
          </SidebarGroupAction>
        </Row>
        <SidebarGroupContent>
          <Text>Hall</Text>
        </SidebarGroupContent>
        <Sidebar.Mobile>
          <Text>On a phone</Text>
        </Sidebar.Mobile>
      </Sidebar.Provider>
    ),
  },
  {
    name: 'AppLayout parts',
    render: () => (
      <AppLayout
        navbar={
          <Navbar>
            <Navbar.Header>
              <AppLayout.MenuToggle />
              <Navbar.Brand>Home</Navbar.Brand>
              <AppLayout.AsideTrigger aria-label="Details" />
            </Navbar.Header>
          </Navbar>
        }
        aside={<Text>Details</Text>}
      >
        <Text>The page</Text>
        <AppLayoutMobileAside>
          <Text>Details</Text>
        </AppLayoutMobileAside>
      </AppLayout>
    ),
  },
  {
    name: 'NavigationList',
    render: () => (
      <NavigationList
        onSelect={nothing}
        sections={[
          {
            title: 'Home',
            items: [
              { value: 'rooms', label: 'Rooms', badge: 8 },
              { value: 'scenes', label: 'Scenes' },
            ],
          },
        ]}
      />
    ),
  },
  {
    name: 'TabBar of the kit',
    render: () => (
      <TabBar
        aria-label="Pages"
        defaultValue="home"
        items={[
          { value: 'home', label: 'Home', icon: <KgxIcon name="home" size={20} /> },
          { value: 'more', label: 'More', icon: <KgxIcon name="menu" size={20} /> },
        ]}
      />
    ),
  },
  {
    name: 'Pagination with a summary',
    render: () => (
      <Pagination page={2} total={5} onChange={nothing}>
        <Pagination.Summary>11–20 of 48</Pagination.Summary>
        <Pagination.Content>
          <Pagination.Item>
            <Pagination.Previous />
          </Pagination.Item>
          <Pagination.Item>
            <Pagination.Next />
          </Pagination.Item>
        </Pagination.Content>
      </Pagination>
    ),
  },
  {
    name: 'Links',
    render: () => (
      <Stack gapPx={10} align="start">
        <Link href="https://example.test">
          Manual
          <Link.Icon />
        </Link>
        <Breadcrumbs>
          <Breadcrumbs.Item href="#">Home</Breadcrumbs.Item>
          <Breadcrumbs.Item>Hall</Breadcrumbs.Item>
        </Breadcrumbs>
        <FloatingTOC>
          <FloatingTOC.Trigger>
            <FloatingTOC.Bar active level={1} />
            <FloatingTOC.Bar level={2} />
          </FloatingTOC.Trigger>
        </FloatingTOC>
      </Stack>
    ),
  },
  {
    name: 'Router',
    render: () => (
      <RouterProvider router={router()}>
        <Routes fallback={<Text>Nothing here</Text>}>
          <Route
            path="/rooms"
            element={
              <Stack gapPx={8} align="start">
                <RouterLink to="/rooms/attic">Attic</RouterLink>
                <RouterOutlet />
              </Stack>
            }
          >
            <Route path="hall" element={<Text>The hall</Text>} />
          </Route>
        </Routes>
      </RouterProvider>
    ),
  },
];
