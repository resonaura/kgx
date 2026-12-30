/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { pct, px } from '@kgx/ir';
import { Box, Button, Checkbox, Divider, Text, TextArea } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { lines, type PageProps } from './parts.js';

const column = { display: 'flex', direction: 'column' } as const;

/** One form, and not groups of settings: there is little to say here. */
export function GeneralPage({ session, settings }: PageProps): React.ReactElement {
  const t = useTranslation();
  return (
    <Box
      style={{
        layout: { ...column, gap: px(16), maxWidth: px(510), alignSelf: 'center', width: pct(100) },
      }}
    >
      <Box style={{ layout: { ...column, gap: px(7) } }}>
        <Text size={13}>{t('Speak the following greeting when VoiceOver starts:')}</Text>
        <TextArea
          ariaLabel={t('Greeting')}
          value={settings.greeting}
          placeholder={t('Welcome to VoiceOver.')}
          onChange={(greeting) => session.change({ greeting })}
          style={lines(72)}
        />
      </Box>
      <Row>
        <Checkbox
          label={t('Use VoiceOver')}
          checked={settings.on}
          onChange={(on) => session.change({ on })}
        />
        <Help>{t('Command-F5 turns VoiceOver on and off from anywhere.')}</Help>
      </Row>
      <Divider />
      <Row>
        <Box
          style={{
            layout: { display: 'flex', direction: 'row', gap: px(8), alignItems: 'center' },
          }}
        >
          <Text size={13} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            {t('Portable Preferences')}
          </Text>
          <Button size="sm" onPress={() => void session.import()}>
            {t('Import…')}
          </Button>
          <Button size="sm" onPress={() => void session.export()}>
            {t('Export…')}
          </Button>
        </Box>
        <Help>{t('A file with these preferences brings them to another computer.')}</Help>
      </Row>
      <Divider />
      <Row>
        <Checkbox
          label={t('Allow VoiceOver to be controlled with Shortcuts')}
          checked={settings.controlled}
          onChange={(controlled) => session.change({ controlled })}
        />
        <Help>{t('Shortcuts can turn VoiceOver on or off, and let it say something.')}</Help>
      </Row>
    </Box>
  );
}

const Row = ({ children }: { readonly children: React.ReactNode }): React.ReactElement => (
  <Box style={{ layout: { ...column, gap: px(5), padding: { left: px(40), right: px(40) } } }}>
    {children}
  </Box>
);
const Help = ({ children }: { readonly children: string }): React.ReactElement => (
  <Text size={11.5} tone="secondary" style={{ typography: { lineHeight: 1.35 } }}>
    {children}
  </Text>
);
