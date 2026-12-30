/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, KgxIcon, Row, Stack, Text } from '@kgx/ui';
import type { SessionPort } from '../../core/ports.js';
import { useTranslation } from '../../locale/i18n.js';
import { Whole, type Fall } from './guard.js';

const LINES = 8;

/** The person sees this in place of a shell that fell, and always has a way out of it. */
export function PanicScreen({
  error,
  goOn,
  session,
}: Fall & { readonly session?: SessionPort }): React.ReactElement {
  const t = useTranslation();
  const [details, setDetails] = React.useState(false);
  const can = (how: 'restart-shell' | 'log-out'): boolean => session?.can.includes(how) === true;
  const said = error ? (error.stack ?? String(error)).split('\n').slice(0, LINES).join('\n') : '';
  return (
    <Stack
      role="alertdialog"
      dataKind="panic"
      ariaLabel={t('YuzuOS ran into a problem')}
      justify="center"
      align="center"
      gapPx={14}
      style={{
        layout: { position: 'absolute', inset: insets(0), zIndex: 9999, padding: insets(24) },
        material: new SolidMaterial(colorToken('surface')),
        pointerEvents: 'auto',
      }}
    >
      <KgxIcon name="warning" size={56} color={colorToken('textSecondary')} />
      <Text size={24} weight={700}>
        {error ? t('YuzuOS ran into a problem') : t('The shell stopped unexpectedly')}
      </Text>
      <Box style={{ layout: { width: pct(100), maxWidth: px(440) } }}>
        <Text size={14} tone="secondary" style={{ typography: { align: 'center' } }}>
          {error
            ? t('Your programs are still running. Go on from here, or restart the shell.')
            : t('It has started again. Programs that were open have to be opened once more.')}
        </Text>
      </Box>
      <Row gapPx={10} style={{ layout: { margin: insets(10, 0, 0, 0) } }}>
        {can('log-out') && <Button onClick={() => session?.end('log-out')}>{t('Log Out')}</Button>}
        {error && can('restart-shell') && (
          <Button onClick={() => session?.end('restart-shell')}>{t('Restart Shell')}</Button>
        )}
        <Button variant="primary" onClick={goOn}>
          {t('Continue')}
        </Button>
      </Row>
      {error && (
        <Button size="sm" variant="ghost" onClick={() => setDetails(!details)}>
          {details ? t('Hide Details') : t('Show Details')}
        </Button>
      )}
      {details && (
        <Box
          style={{
            layout: { maxWidth: px(640), padding: insets(12, 14) },
            corners: corners(12, 'superellipse', 1.4),
            material: new SolidMaterial(colorToken('glassField')),
          }}
        >
          <Text size={11} mono>
            {said}
          </Text>
        </Box>
      )}
    </Stack>
  );
}

/** The screen above instead of whatever fails below it. */
export const ShellGuard = ({
  fell = false,
  session,
  children,
}: {
  readonly fell?: boolean | undefined;
  readonly session?: SessionPort;
  readonly children: React.ReactNode;
}): React.ReactElement => (
  <Whole fell={fell} screen={(fall) => <PanicScreen {...fall} {...(session ? { session } : {})} />}>
    {children}
  </Whole>
);
