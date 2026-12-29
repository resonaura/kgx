/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, px } from '@kgx/ir';
import {
  ActionMenu,
  Box,
  Button,
  KgxIcon,
  WINDOW_HEADER_HEIGHT,
  WINDOW_LIGHTS_INSET,
  WindowControls,
  type MenuEntry,
} from '@kgx/ui';
import type { ProgramWindow } from '../../host.js';
import { modeItems } from '../menus.js';
import type { CalculatorSession } from '../session.js';
import { Sign } from './signs.js';
import { useTranslation, useLocalize, localizeMenu } from '../../../locale/i18n.js';

const ROUND = {
  layout: {
    width: px(36),
    height: px(36),
    minHeight: px(36),
    padding: insets(0),
    flexShrink: 0,
  },
};

/** Chooses the way to count. */
function ModeButton({ session }: { readonly session: CalculatorSession }) {
  const t = useTranslation();
  const localize = useLocalize();
  const [open, setOpen] = React.useState(false);
  const signs = ['basic', 'scientific', 'programmer', 'formulas'];
  const items = modeItems(session).map((item, index): MenuEntry => {
    const name = signs[index];
    return name === undefined || item === 'separator' || !('onSelect' in item)
      ? item
      : {
          ...item,
          icon: <Sign name={name} size={18} color={colorToken('textPrimary')} width={1.6} />,
        };
  });
  return (
    <ActionMenu
      aria-label={t('Mode')}
      open={open}
      onOpenChange={setOpen}
      items={localizeMenu(items, localize)}
      trigger={
        <Button
          isIconOnly
          icon={<KgxIcon icon="calculator" size={18} strokeWidth={1.8} />}
          aria-label={t('Mode')}
          title={t('Mode')}
          aria-expanded={open}
          onPress={() => setOpen(!open)}
          style={ROUND}
        />
      }
    />
  );
}

/** The top of the window, as high as in every program. */
export function Header({
  window,
  session,
  history,
  lights,
  mode = true,
}: {
  readonly window: ProgramWindow;
  readonly session: CalculatorSession;
  /** Has the button of the history. */
  readonly history?: boolean;
  readonly lights: boolean;
  readonly mode?: boolean;
}) {
  const t = useTranslation();
  const { controls } = window;
  const shown = session.state.history;
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'between',
          height: px(WINDOW_HEADER_HEIGHT),
          padding: insets(0, 8, 0, lights ? WINDOW_LIGHTS_INSET : 8),
          flexShrink: 0,
        },
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            flexGrow: mode ? 0 : 1,
            gap: px(6),
          },
        }}
      >
        {lights && controls ? <WindowControls {...controls} /> : <Box />}
        {history && (
          <Button
            isIconOnly
            icon={<KgxIcon icon="panel-left" size={18} strokeWidth={1.8} />}
            aria-label={shown ? t('Hide History') : t('Show History')}
            title={shown ? t('Hide History') : t('Show History')}
            onPress={session.turnHistory}
            style={ROUND}
          />
        )}
      </Box>
      {mode && <ModeButton session={session} />}
    </Box>
  );
}
