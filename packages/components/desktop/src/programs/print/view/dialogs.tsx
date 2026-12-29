/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, KgxIcon, Pressable, ProgressBar, Row, Stack, Text, Toggle } from '@kgx/ui';
import { paperOf, type FoundPrinter, type Printer } from '../../../core/printing.js';
import { useLocalize, useTranslation } from '../../../locale/i18n.js';
import { phraseWords, type Said } from '../../../locale/phrase.js';
import { Ask } from '../../ask.js';
import { reasonOf } from '../desk.js';
import { PRINTER_STATES } from '../names.js';
import type { PrintSession } from '../session.js';
import { printerSign, SIGNS } from '../signs.js';

function Fact({ name, value }: { readonly name: string; readonly value: string }) {
  return (
    <Row align="start" gapPx={12}>
      <Box style={{ layout: { width: px(118), flexShrink: 0 } }}>
        <Text size={12} tone="muted" style={{ typography: { align: 'right' } }}>
          {name}
        </Text>
      </Box>
      <Box style={{ layout: { flexGrow: 1, width: px(0) } }}>
        <Text size={12}>{value}</Text>
      </Box>
    </Row>
  );
}

function Info({ printer, onClose }: { readonly printer: Printer; readonly onClose: () => void }) {
  const t = useTranslation();
  const localize = useLocalize();
  const { name, model, place, address, state, color, duplex, papers, supplies } = printer;
  const yes = (is: boolean): string => t(is ? 'Yes' : 'No');
  return (
    <Ask
      title={name}
      confirm="Done"
      cancel="Close"
      width={460}
      onConfirm={onClose}
      onClose={onClose}
    >
      <Row align="center" gapPx={16}>
        <KgxIcon icon={printerSign(printer)} size={44} color={colorToken('accent')} />
        <Stack gapPx={6} style={{ layout: { flexGrow: 1, width: px(0) } }}>
          <Fact name={t('Model')} value={model || '—'} />
          <Fact name={t('Location')} value={place || '—'} />
          <Fact name={t('Address')} value={address || '—'} />
          <Fact name={t('Status')} value={t(PRINTER_STATES[state])} />
          <Fact name={t('Color')} value={yes(color)} />
          <Fact name={t('Double-Sided')} value={yes(duplex)} />
          <Fact
            name={t('Paper')}
            value={papers.map((id) => localize(paperOf(id).name)).join(', ') || '—'}
          />
          <Fact
            name={t('Supply Levels')}
            value={
              supplies
                .map(
                  ({ name: ink, level }) =>
                    `${localize(ink)} ${level === undefined ? '—' : `${Math.round(level)} %`}`,
                )
                .join(', ') || '—'
            }
          />
        </Stack>
      </Row>
    </Ask>
  );
}

function PrinterSettings({
  session,
  printer,
  onClose,
}: {
  readonly session: PrintSession;
  readonly printer: Printer;
  readonly onClose: () => void;
}) {
  const t = useTranslation();
  const { port } = session;
  const line = (label: string, is: boolean, change: () => void, disabled = false) => (
    <Row align="center" justify="between">
      <Text size={13}>{label}</Text>
      <Toggle aria-label={label} isOn={is} isDisabled={disabled} onIsOnChange={change} />
    </Row>
  );
  return (
    <Ask
      title={t('Settings of “{name}”', { name: printer.name })}
      confirm="Done"
      cancel="Close"
      width={420}
      onConfirm={onClose}
      onClose={onClose}
    >
      <Stack gapPx={12}>
        {line(
          t('Default Printer'),
          printer.standard,
          () => session.attempt(() => port.setStandard(printer.id)),
          printer.standard,
        )}
        {line(
          t('Accept and Print Jobs'),
          printer.state !== 'paused',
          () => session.togglePause(printer),
          printer.state === 'offline',
        )}
        <Text size={11.5} tone="muted">
          {t(
            'The sheet for printing begins with the default printer. Jobs wait while a printer is paused.',
          )}
        </Text>
      </Stack>
    </Ask>
  );
}

/** Looks around for printers for as long as it is open. */
function AddPrinter({
  session,
  onClose,
}: {
  readonly session: PrintSession;
  readonly onClose: () => void;
}) {
  const t = useTranslation();
  const [found, setFound] = React.useState<readonly FoundPrinter[] | null>(null);
  const [chosen, setChosen] = React.useState<string | null>(null);
  const [trouble, setTrouble] = React.useState<Said | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    const stop = new AbortController();
    (session.port.look?.(stop.signal) ?? Promise.resolve([])).then(
      (all) => {
        if (!stop.signal.aborted) setFound(all);
      },
      (error: unknown) => {
        if (stop.signal.aborted) return;
        setFound([]);
        setTrouble(reasonOf(error));
      },
    );
    return () => stop.abort();
  }, [session]);
  const one = found?.find(({ address }) => address === chosen);
  return (
    <Ask
      title={t('Add Printer')}
      description={t('Printers that are on and in the same network are found by themselves.')}
      confirm="Add"
      width={440}
      disabled={!one || busy}
      onConfirm={() => {
        const { add } = session.port;
        if (!one || !add) return;
        setBusy(true);
        setTrouble(null);
        add(one).then(onClose, (error: unknown) => {
          setBusy(false);
          setTrouble(reasonOf(error));
        });
      }}
      onClose={onClose}
    >
      <Box
        role="listbox"
        ariaLabel={t('Printers')}
        style={{
          layout: { minHeight: px(150), maxHeight: px(240), padding: insets(6), overflowY: 'auto' },
          corners: corners(12, 'superellipse', 1.4),
          material: new SolidMaterial(colorToken('textPrimary', 0.05)),
        }}
      >
        {found === null && (
          <Stack gapPx={10} style={{ layout: { padding: insets(14, 10) } }}>
            <Text size={12} tone="muted">
              {t('Looking for printers…')}
            </Text>
            <ProgressBar aria-label={t('Looking for printers…')} isIndeterminate />
          </Stack>
        )}
        {found?.length === 0 && (
          <Text size={12} tone="muted" style={{ layout: { padding: insets(14, 10) } }}>
            {t('No other printers were found.')}
          </Text>
        )}
        {found?.map(({ name, model, address }) => {
          const on = address === chosen;
          return (
            <Pressable
              key={address}
              ariaLabel={name}
              ariaSelected={on}
              onActivate={() => setChosen(address)}
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  gap: px(10),
                  width: pct(100),
                  height: px(44),
                  padding: insets(0, 10),
                },
                corners: corners(9, 'superellipse', 1.4),
                material: new SolidMaterial(
                  on ? colorToken('selectionHighlight') : transparentColor,
                ),
              }}
            >
              <KgxIcon icon={SIGNS.laser} size={20} color={colorToken('accent')} />
              <Box style={{ layout: { flexGrow: 1, width: px(0) } }}>
                <Text
                  size={13}
                  weight={500}
                  style={{ typography: { truncate: true, align: 'left' } }}
                >
                  {name}
                </Text>
                <Text
                  size={11}
                  tone="muted"
                  style={{ typography: { truncate: true, align: 'left' } }}
                >
                  {model || address}
                </Text>
              </Box>
            </Pressable>
          );
        })}
      </Box>
      {trouble !== null && (
        <Text size={12} tone="critical" role="alert">
          {phraseWords(trouble, t)}
        </Text>
      )}
    </Ask>
  );
}

export function PrintDialogs({ session }: { readonly session: PrintSession }) {
  const t = useTranslation();
  const { dialog } = session.view.state();
  const { printer, port } = session;
  const close = (): void => session.set({ dialog: null });
  if (dialog === 'add') return <AddPrinter session={session} onClose={close} />;
  if (dialog === null || !printer) return null;
  if (dialog === 'info') return <Info printer={printer} onClose={close} />;
  if (dialog === 'settings')
    return <PrinterSettings session={session} printer={printer} onClose={close} />;
  return (
    <Ask
      title={t('Remove “{name}”?', { name: printer.name })}
      description={t(
        'What waits for this printer will not be printed. You can add it again later.',
      )}
      confirm="Remove"
      destructive
      onConfirm={() => {
        close();
        session.set({ chosen: null });
        session.attempt(() => port.remove?.(printer.id) ?? Promise.resolve());
      }}
      onClose={close}
    />
  );
}
