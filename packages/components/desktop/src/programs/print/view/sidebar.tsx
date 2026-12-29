/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, ContextMenu, KgxIcon, Pressable, ScrollView, Text } from '@kgx/ui';
import type { Printer } from '../../../core/printing.js';
import { localizeMenu, useLocalize, useTranslation } from '../../../locale/i18n.js';
import { printerMenu } from '../menus.js';
import { PRINTER_STATES } from '../names.js';
import type { PrintSession } from '../session.js';
import { printerSign, SIGNS } from '../signs.js';
import { FILL, Target, useLook, usePrinting } from './parts.js';

function Pill({
  children,
  strong,
}: {
  readonly children: string;
  readonly strong?: boolean;
}): React.ReactElement {
  return (
    <Box
      style={{
        layout: { padding: insets(1.5, 6.5), flexShrink: 0 },
        corners: corners(9, 'round'),
        material: new SolidMaterial(strong ? colorToken('accent') : colorToken('textPrimary', 0.1)),
      }}
    >
      <Text
        size={10}
        weight={600}
        {...(strong ? {} : { tone: 'secondary' as const })}
        style={{
          typography: {
            tabularNums: true,
            ...(strong ? { color: colorToken('accentForeground') } : {}),
          },
        }}
      >
        {children}
      </Text>
    </Box>
  );
}

function PrinterLine({
  session,
  printer,
  on,
}: {
  readonly session: PrintSession;
  readonly printer: Printer;
  readonly on: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { id, name, standard, state } = printer;
  const waiting = session.waiting(id);
  return (
    <ContextMenu
      aria-label={name}
      style={FILL}
      items={localizeMenu(printerMenu(session, printer), localize)}
    >
      <Target
        session={session}
        id={`line ${id}`}
        printer={id}
        style={{ ...FILL, corners: corners(11, 'superellipse', 1.4) }}
      >
        <Pressable
          ariaLabel={`${name}, ${t(PRINTER_STATES[state])}`}
          ariaSelected={on}
          onActivate={() => session.set({ chosen: id, job: null })}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(9),
              width: pct(100),
              height: px(44),
              padding: insets(0, 9),
            },
            corners: corners(11, 'superellipse', 1.4),
            material: new SolidMaterial(on ? colorToken('selectionHighlight') : transparentColor),
            states: on
              ? {}
              : { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
          }}
        >
          <KgxIcon icon={printerSign(printer)} size={22} color={colorToken('accent')} />
          <Box style={{ layout: { flexGrow: 1, width: px(0) } }}>
            <Text size={13} weight={500} style={{ typography: { truncate: true, align: 'left' } }}>
              {name}
            </Text>
            <Text
              size={11}
              tone={state === 'offline' ? 'critical' : 'muted'}
              style={{ typography: { truncate: true, align: 'left' } }}
            >
              {t(PRINTER_STATES[state])}
            </Text>
          </Box>
          {standard && <Pill>{t('Default')}</Pill>}
          {waiting > 0 && <Pill strong>{String(waiting)}</Pill>}
        </Pressable>
      </Target>
    </ContextMenu>
  );
}

export function PrintSidebar({ session }: { readonly session: PrintSession }): React.ReactElement {
  const t = useTranslation();
  const { printers } = usePrinting(session);
  useLook(session);
  const { printer } = session;
  return (
    <Box
      style={{
        layout: { display: 'flex', direction: 'column', height: pct(100), minHeight: px(0) },
      }}
    >
      <ScrollView
        style={{
          layout: { flexGrow: 1, height: px(0), minHeight: px(0), padding: insets(0, 10, 10, 10) },
        }}
      >
        <Box style={{ layout: { padding: insets(10, 6, 4, 9) } }}>
          <Text size={11} weight={600} tone="muted">
            {t('Printers')}
          </Text>
        </Box>
        {printers.map((one) => (
          <PrinterLine key={one.id} session={session} printer={one} on={one.id === printer?.id} />
        ))}
      </ScrollView>
      {session.port.add && (
        <Box style={{ layout: { padding: insets(6, 10, 10, 10), flexShrink: 0 } }}>
          <Pressable
            ariaLabel={t('Add Printer…')}
            onActivate={() => session.set({ dialog: 'add' })}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(8),
                width: pct(100),
                height: px(30),
                padding: insets(0, 9),
              },
              corners: corners(9, 'superellipse', 1.4),
              states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
            }}
          >
            <KgxIcon icon={SIGNS.plus} size={16} color={colorToken('textSecondary')} />
            <Text size={12} weight={500} tone="secondary">
              {t('Add Printer…')}
            </Text>
          </Pressable>
        </Box>
      )}
    </Box>
  );
}
