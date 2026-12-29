/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets } from '@kgx/ir';
import { Row, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { TabButton } from '../../tabs.js';
import type { ViewerSession, ViewerState } from '../session.js';

/** The documents of the window, once there are several. */
export function DocumentTabs({
  session,
  state,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
}): React.ReactElement | null {
  const t = useTranslation();
  if (state.tabs.length < 2) return null;
  return (
    <Row
      role="tablist"
      gapPx={4}
      style={{ layout: { padding: insets(4, 8), flexShrink: 0, overflow: 'hidden' } }}
    >
      {state.tabs.map(({ id, name }) => {
        const active = id === state.tab;
        const known = active ? (state.activeId === null ? '' : state.name) : name;
        return (
          <TabButton
            key={id}
            active={active}
            onChoose={() => void session.chooseTab(id)}
            onClose={() => void session.closeTab(id)}
          >
            <Text size={12.5} style={{ typography: { truncate: true } }}>
              {known || t('New Tab')}
            </Text>
          </TabButton>
        );
      })}
    </Row>
  );
}
