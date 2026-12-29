/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { AlertDialog, Box, Button, KgxIcon, Pressable, Row, ScrollView, Text } from '@kgx/ui';
import { useTranslation } from '../../../../locale/i18n.js';
import { SIGNS, type Source } from '../../icons.js';
import { PAGE_NAMES } from '../../names.js';
import { PAGES, type MailSession, type SettingsPage } from '../../session.js';
import { AccountsPage } from './accounts.js';
import {
  ComposingPage,
  FontsPage,
  GeneralPage,
  JunkPage,
  RulesPage,
  ViewingPage,
} from './pages.js';
import { SignaturesPage } from './signatures.js';

const PAGE_SIGNS: Readonly<Record<SettingsPage, Source>> = {
  general: SIGNS.gear,
  accounts: SIGNS.person,
  junk: SIGNS.junk,
  fonts: SIGNS.letters,
  viewing: SIGNS.read,
  composing: SIGNS.write,
  signatures: SIGNS.sign,
  rules: SIGNS.filter,
};
const SHOWN: Readonly<
  Record<SettingsPage, React.ComponentType<{ readonly session: MailSession }>>
> = {
  general: GeneralPage,
  accounts: AccountsPage,
  junk: JunkPage,
  fonts: FontsPage,
  viewing: ViewingPage,
  composing: ComposingPage,
  signatures: SignaturesPage,
  rules: RulesPage,
};

export function MailSettings({
  session,
  page,
  height,
}: {
  readonly session: MailSession;
  readonly page: SettingsPage;
  readonly height: number;
}): React.ReactElement {
  const t = useTranslation();
  const Shown = SHOWN[page];
  const close = (): void => session.set({ settings: null, account: null });
  return (
    <AlertDialog
      open
      title={t('Mail Settings')}
      style={{ layout: { maxWidth: px(780) } }}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      actions={
        <Row justify="end">
          <Button variant="primary" onClick={close}>
            {t('Done')}
          </Button>
        </Row>
      }
    >
      <Row wrap justify="center" gapPx={4} role="tablist" ariaLabel={t('Mail Settings')}>
        {PAGES.map((one) => (
          <Pressable
            key={one}
            role="tab"
            ariaSelected={one === page}
            ariaLabel={t(PAGE_NAMES[one])}
            onActivate={() => session.set({ settings: one })}
            style={{
              layout: {
                display: 'flex',
                direction: 'column',
                alignItems: 'center',
                gap: px(3),
                width: px(84),
                padding: insets(6, 2),
              },
              corners: corners(10, 'superellipse', 1.4),
              material: new SolidMaterial(
                one === page ? colorToken('selectionHighlight') : transparentColor,
              ),
              states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
            }}
          >
            <KgxIcon
              icon={PAGE_SIGNS[one]}
              size={21}
              color={colorToken(one === page ? 'accent' : 'textSecondary')}
            />
            <Text size={11} style={{ typography: { align: 'center', maxLines: 2 } }}>
              {t(PAGE_NAMES[one])}
            </Text>
          </Pressable>
        ))}
      </Row>
      <ScrollView key={page} style={{ layout: { maxHeight: px(Math.max(160, height - 260)) } }}>
        <Box style={{ layout: { padding: insets(12, 2) } }}>
          <Shown session={session} />
        </Box>
      </ScrollView>
    </AlertDialog>
  );
}
