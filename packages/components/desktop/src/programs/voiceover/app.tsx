/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { insets, pct, px } from '@kgx/ir';
import {
  Box,
  Row,
  ScrollView,
  SearchField,
  SidebarLayout,
  Text,
  WindowControls,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { BARE, useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { column, HEADER, Tool, Tools } from '../tools.js';
import { pagesFor } from './find.js';
import { Help } from './help.js';
import { PAGE_NAMES } from './names.js';
import { ActivitiesPage } from './pages/activities.js';
import { CommandersPage } from './pages/commanders.js';
import { GeneralPage } from './pages/general.js';
import type { PageProps } from './pages/parts.js';
import {
  BraillePage,
  NavigationPage,
  Note,
  VerbosityPage,
  VisualsPage,
  WebPage,
} from './pages/simple.js';
import { SoundPage } from './pages/sound.js';
import { SpeechPage } from './pages/speech.js';
import { PAGES, type Page, type UtilitySession } from './session.js';
import { Pages } from './sidebar.js';

const SIDEBAR = 222;
const BODY = 440;
const SEARCH = 220;

const VIEWS: Readonly<Record<Page, (props: PageProps) => React.ReactElement>> = {
  general: GeneralPage,
  verbosity: VerbosityPage,
  speech: SpeechPage,
  navigation: NavigationPage,
  web: WebPage,
  sound: SoundPage,
  visuals: VisualsPage,
  commanders: CommandersPage,
  braille: BraillePage,
  activities: ActivitiesPage,
};

function press(session: UtilitySession, event: HostKeyEvent): boolean {
  const key = event.key.toLowerCase();
  if (event.metaKey || event.ctrlKey) {
    if (event.altKey && (key === 's' || key === 'ß')) session.fold();
    else return false;
    return true;
  }
  // The arrows go through the pages only while nothing in one of them has the keyboard.
  if (event.target !== event.currentTarget || event.altKey) return false;
  if (key === 'arrowdown') session.step(1);
  else if (key === 'arrowup') session.step(-1);
  else return false;
  return true;
}

/** The settings of the screen reader. */
export function UtilityApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: UtilitySession;
}): React.ReactElement {
  const t = useTranslation();
  const look = React.useSyncExternalStore(
    session.look.subscribe,
    session.look.state,
    session.look.state,
  );
  const settings = React.useSyncExternalStore(
    session.settings.subscribe,
    session.settings.state,
    session.settings.state,
  );
  const { page } = look;
  const narrow = window.width < SIDEBAR + BODY;
  const [aside, setAside] = React.useState(false);
  React.useEffect(() => setAside(false), [narrow, page]);
  const [query, setQuery] = React.useState('');
  const found = pagesFor(query, t);
  const sidebar = narrow ? aside : look.sidebar;
  useBackdrop(window, sidebar ? SIDEBAR : 0);
  const ground = useWindowKeys(window, page);
  const View = VIEWS[page];
  const buttons = window.controls && <WindowControls {...window.controls} />;
  const toggle = (
    <Tool
      label={t(sidebar ? 'Hide Sidebar' : 'Show Sidebar')}
      icon="panel-left"
      action={() => (narrow ? setAside(!aside) : session.fold())}
    />
  );
  return (
    <Box
      boxRef={ground}
      dataKind="voiceover-app"
      tabIndex={0}
      onKeyDown={(event) => {
        if (!press(session, event)) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      style={{
        layout: { position: 'relative', width: pct(100), height: pct(100), overflow: 'hidden' },
      }}
    >
      <SidebarLayout
        collapses={false}
        style={BARE}
        height={window.height}
        {...(sidebar
          ? {
              sidebar: {
                width: SIDEBAR,
                ariaLabel: t('VoiceOver Utility'),
                backdrop: window.backdrop !== undefined,
                header: (
                  <Row justify="between" align="center" style={{ layout: { height: px(36) } }}>
                    {buttons}
                    <Tools>{toggle}</Tools>
                  </Row>
                ),
                children: (
                  <Pages
                    pages={found.length > 0 ? found : PAGES}
                    chosen={page}
                    onPick={session.go}
                  />
                ),
              },
            }
          : {})}
      >
        <Box style={{ layout: { ...column.layout, flexGrow: 1, width: pct(100) } }}>
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(8),
                width: pct(100),
                height: px(HEADER),
                flexShrink: 0,
                padding: insets(0, 14, 0, sidebar ? 20 : WINDOW_LIGHTS_INSET),
              },
            }}
          >
            {!sidebar && buttons}
            {!sidebar && <Tools>{toggle}</Tools>}
            <Text
              size={15}
              weight={600}
              role="heading"
              style={{ layout: { flexGrow: 1, width: px(0) }, typography: { truncate: true } }}
            >
              {t(sidebar ? 'VoiceOver Utility' : PAGE_NAMES[page])}
            </Text>
            <SearchField
              aria-label={t('search')}
              placeholder={t('search')}
              value={query}
              onChange={setQuery}
              onKeyDown={(event) => {
                const [first] = found;
                if (event.key === 'Enter' && query.trim() !== '' && first) session.go(first);
                else if (event.key === 'Escape' && query !== '') setQuery('');
                else return;
                event.preventDefault();
                event.stopPropagation();
              }}
              style={{ layout: { width: px(narrow ? 150 : SEARCH) } }}
            />
          </Box>
          <ScrollView
            key={page}
            style={{ layout: { flexGrow: 1, flexShrink: 1, height: px(0), width: pct(100) } }}
          >
            <Box
              style={{
                layout: {
                  ...column.layout,
                  gap: px(16),
                  padding: insets(page === 'general' ? 34 : 4, 20, 24, 20),
                },
              }}
            >
              <Note session={session} />
              <View session={session} settings={settings} />
            </Box>
          </ScrollView>
          {page === 'general' && <Help />}
        </Box>
      </SidebarLayout>
    </Box>
  );
}
