/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, px } from '@kgx/ir';
import {
  ActionMenu,
  AlertDialog,
  Box,
  Button,
  Input,
  Row,
  Select,
  Stack,
  Text,
  useKgxUi,
  type MenuEntry,
} from '@kgx/ui';
import type { PrintSource } from '../../../core/printing.js';
import { localizeMenu, useLocalize, useTranslation } from '../../../locale/i18n.js';
import { phraseWords, type Said } from '../../../locale/phrase.js';
import { pdfNameOf, reasonOf, type PrintDesk } from '../desk.js';
import { impose } from '../paper/impose.js';
import type { PrintChoice } from './choice.js';
import { Line, Options, usePaperItems } from './options.js';
import { Preview, useLaid } from './preview.js';

const PREVIEW = { width: 300, height: 432 } as const;
const [USUAL, LAST, SAVE, FORGET, OWN] = ['usual', 'last', 'save', 'forget', 'own'] as const;

function Sheet({
  desk,
  source,
}: {
  readonly desk: PrintDesk;
  readonly source: PrintSource;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { viewport } = useKgxUi();
  const { printers } = React.useSyncExternalStore(
    desk.port.subscribe,
    desk.port.state,
    desk.port.state,
  );
  const { presets, last } = React.useSyncExternalStore(
    desk.view.subscribe,
    desk.view.state,
    desk.view.state,
  );
  const [wanted, setWanted] = React.useState<string | null>(null);
  const printer =
    printers.find(({ id }) => id === wanted) ??
    printers.find(({ standard }) => standard) ??
    printers[0];
  const [preset, setPreset] = React.useState<string>(USUAL);
  const [chosen, setChosen] = React.useState<PrintChoice>(() => desk.usual());
  const [range, setRange] = React.useState<string | null>(null);
  const [naming, setNaming] = React.useState<string | null>(null);
  const [menu, setMenu] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [trouble, setTrouble] = React.useState<Said | null>(null);
  const papers = usePaperItems(printer);
  // A printer without this paper takes the first that it has.
  const fits = papers.some(({ value }) => value === chosen.paper);
  const choice: PrintChoice = {
    ...chosen,
    ...(fits || !papers[0] ? {} : { paper: papers[0].value }),
    ...(printer?.duplex === false ? { sides: 'one' as const } : {}),
    ...(printer?.color === false ? { color: false } : {}),
  };
  const state = useLaid(source, choice, range ?? '', desk.host.filters);
  const { laid } = state;
  const ready = laid !== null && laid.sheets.length > 0 && !state.busy && !busy;

  const attempt = (work: () => Promise<boolean | (() => void)>): void => {
    setBusy(true);
    setTrouble(null);
    work().then(
      (done) => {
        setBusy(false);
        if (done) desk.close();
        // The sheet gives the keys back to its window as it goes; what is shown next takes them after.
        if (typeof done === 'function') setTimeout(done);
      },
      (error: unknown) => {
        setBusy(false);
        setTrouble(reasonOf(error));
      },
    );
  };
  const set = (patch: Partial<PrintChoice>): void => {
    setChosen({ ...choice, ...patch });
    setPreset(OWN);
  };
  const choosePreset = (next: string): void => {
    if (next === SAVE) return setNaming('');
    if (next === FORGET) {
      desk.forget(preset.slice(1));
      return choosePreset(USUAL);
    }
    setPreset(next);
    const found = presets.find(({ name }) => `=${name}` === next)?.choice;
    setChosen(next === LAST ? (last ?? desk.usual()) : (found ?? desk.usual()));
  };
  const { save, show, browser, center } = desk.host;
  const pdf = async (): Promise<Uint8Array> => {
    if (!laid) throw new Error('This document cannot be printed.');
    return impose(laid.model, laid.sheets);
  };
  const name = pdfNameOf(source.title);
  const items: readonly MenuEntry[] = [
    ...(show
      ? [
          {
            label: 'Open in Viewer',
            onSelect: () => attempt(async () => show(name, await pdf())),
          },
        ]
      : []),
    ...(save
      ? [
          {
            label: 'Save as PDF…',
            onSelect: () => attempt(async () => save(name, await pdf())),
          },
        ]
      : []),
    ...(browser
      ? [
          {
            label: 'Print with the Browser…',
            onSelect: () =>
              attempt(async () => {
                browser(await pdf());
                return true;
              }),
          },
        ]
      : []),
  ];
  const wide = viewport.width >= 700;
  const saved = preset.startsWith('=');
  const named = naming?.trim() ?? '';
  return (
    <AlertDialog
      open
      dismissible
      autoFocus
      onOpenChange={(open) => {
        if (!open) desk.close();
      }}
      title={t('Print')}
      style={{ layout: { maxWidth: px(wide ? 740 : 400) } }}
    >
      <Row align="start" gapPx={22}>
        {wide && <Preview state={state} {...PREVIEW} />}
        <Stack gapPx={9} style={{ layout: { flexGrow: 1, width: px(0) } }}>
          <Line label="Printer">
            {printer ? (
              <Select<string>
                aria-label={t('Printer')}
                value={printer.id}
                items={printers.map(({ id, name: label }) => ({ value: id, label }))}
                onChange={setWanted}
              />
            ) : (
              <>
                <Text size={12}>{t('No printer is added yet.')}</Text>
                {center && (
                  <Button
                    onClick={() => {
                      desk.close();
                      center();
                    }}
                  >
                    {t('Print Center')}
                  </Button>
                )}
              </>
            )}
          </Line>
          <Line label="Presets">
            {naming === null ? (
              <Select<string>
                aria-label={t('Presets')}
                value={preset}
                items={[
                  { value: USUAL, label: t('Default Settings') },
                  ...(last ? [{ value: LAST, label: t('Last Used Settings') }] : []),
                  ...presets.map((one) => ({ value: `=${one.name}`, label: one.name })),
                  ...(preset === OWN ? [{ value: OWN, label: t('Custom') }] : []),
                  { value: SAVE, label: t('Save as Preset…') },
                  ...(saved ? [{ value: FORGET, label: t('Delete Preset') }] : []),
                ]}
                onChange={choosePreset}
              />
            ) : (
              <>
                <Box style={{ layout: { flexGrow: 1, width: px(0) } }}>
                  <Input
                    fullWidth
                    autoFocus
                    aria-label={t('Preset Name')}
                    placeholder={t('Preset Name')}
                    value={naming}
                    onChange={setNaming}
                  />
                </Box>
                <Button
                  disabled={named === ''}
                  onClick={() => {
                    desk.keep(named, choice);
                    setPreset(`=${named}`);
                    setNaming(null);
                  }}
                >
                  {t('Save')}
                </Button>
              </>
            )}
          </Line>
          <Options
            printer={printer}
            choice={choice}
            landscape={laid?.landscape ?? choice.landscape ?? false}
            range={range}
            set={set}
            setRange={setRange}
            filters={desk.host.filters}
          />
        </Stack>
      </Row>
      {(trouble ?? (wide ? null : state.trouble)) !== null && (
        <Text size={12} tone="critical" role="alert">
          {phraseWords(trouble ?? state.trouble ?? '', t)}
        </Text>
      )}
      <Row align="center" gapPx={8} style={{ layout: { padding: insets(4, 0, 0, 0) } }}>
        {items.length > 0 && (
          <ActionMenu
            open={menu}
            onOpenChange={setMenu}
            items={localizeMenu(items, localize)}
            aria-label="PDF"
            trigger={
              <Button disabled={!ready} onClick={() => setMenu(!menu)}>
                PDF
              </Button>
            }
          />
        )}
        <Text size={12} tone="muted" style={{ typography: { tabularNums: true } }}>
          {laid && laid.sheets.length > 0
            ? t('Sheets: {count}', { count: laid.sheets.length * choice.copies })
            : ''}
        </Text>
        <Box style={{ layout: { flexGrow: 1 } }} />
        <Button onClick={() => desk.close()}>{t('Cancel')}</Button>
        <Button
          variant="primary"
          disabled={!ready || !printer}
          onClick={() =>
            attempt(async () => {
              if (!laid || !printer) return false;
              await desk.print(printer.id, source.title, laid, choice);
              return true;
            })
          }
        >
          {t('Print')}
        </Button>
      </Row>
    </AlertDialog>
  );
}

/** The sheet of the system for printing, over the window that asked for it. */
export function PrintSheet({
  desk,
  window,
}: {
  readonly desk: PrintDesk;
  /** Which window this is, where many are drawn in one place. */
  readonly window?: number;
}): React.ReactElement | null {
  const { asked } = React.useSyncExternalStore(
    desk.view.subscribe,
    desk.view.state,
    desk.view.state,
  );
  if (!asked || (window !== undefined && asked.window !== null && asked.window !== window))
    return null;
  return <Sheet key={asked.source.title} desk={desk} source={asked.source} />;
}
