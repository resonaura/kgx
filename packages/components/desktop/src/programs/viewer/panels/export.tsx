/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import {
  AlertDialog,
  Button,
  formatFileSize,
  Input,
  Row,
  Select,
  Slider,
  Stack,
  Text,
  Toggle,
  useUiLanguage,
} from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { FilterSelect } from '../../filters/select.js';
import type { ColorFilter } from '../../filters/filter.js';
import type { ExportChoice, ExportFormat } from '../export.js';
import type { ViewerSession, ViewerState } from '../session.js';

const FORMATS: readonly { readonly value: ExportFormat; readonly label: string }[] = [
  { value: 'jpeg', label: 'JPEG' },
  { value: 'pdf', label: 'PDF' },
  { value: 'png', label: 'PNG' },
  { value: 'webp', label: 'WebP' },
];
const DENSITIES = [72, 150, 300, 600] as const;
/** The slider rests this long before the file is made to say how large it is. */
const REST_MS = 250;

/** Another format for the document, how good it is, and a password for a PDF. */
export function ExportSheet({
  session,
  state,
  first,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
  readonly first: ExportFormat;
}): React.ReactElement {
  const t = useTranslation();
  const language = useUiLanguage();
  const [format, setFormat] = React.useState(first);
  const [quality, setQuality] = React.useState(80);
  const [dpi, setDpi] = React.useState<number>(150);
  const [locked, setLocked] = React.useState(false);
  const [password, setPassword] = React.useState('');
  const [again, setAgain] = React.useState('');
  const [size, setSize] = React.useState<number | string | null>(null);
  const [filter, setFilter] = React.useState<ColorFilter>();
  const [busy, setBusy] = React.useState(false);

  const paged = state.kind === 'pdf';
  const lossy = format === 'jpeg' || format === 'webp' || (format === 'pdf' && !paged);
  const secret = format === 'pdf' && locked;
  const differs = secret && again !== '' && again !== password;
  const ready =
    !busy && typeof size !== 'string' && (!secret || (password !== '' && again === password));
  const choice: ExportChoice = {
    format,
    quality: quality / 100,
    dpi,
    password: secret ? password : '',
    ...(filter ? { filter } : {}),
  };
  const close = (): void => session.set({ exportSheet: null });

  React.useEffect(() => {
    let wanted = true;
    setSize(null);
    const timer = setTimeout(() => {
      // The password changes nothing about the size that anyone would notice.
      session
        .measureExport({
          format,
          quality: quality / 100,
          dpi,
          password: '',
          ...(filter ? { filter } : {}),
        })
        .then(
          (bytes) => {
            if (wanted) setSize(bytes);
          },
          (error: unknown) => {
            if (wanted) setSize(error instanceof Error ? error.message : String(error));
          },
        );
    }, REST_MS);
    return () => {
      wanted = false;
      clearTimeout(timer);
    };
  }, [session, format, quality, dpi, filter]);

  const field = (label: string, value: string, change: (text: string) => void) => (
    <Row align="center" justify="between" gapPx={10}>
      <Text size={12}>{label}</Text>
      <Input
        type="password"
        aria-label={label}
        value={value}
        onChange={change}
        style={{ layout: { width: px(180) } }}
      />
    </Row>
  );
  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={t('Export “{name}”', { name: state.name })}
      style={{ layout: { maxWidth: px(372) } }}
      actions={
        <Row justify="end" gapPx={8}>
          <Button onClick={close}>{t('Cancel')}</Button>
          <Button
            variant="primary"
            disabled={!ready}
            onClick={() => {
              setBusy(true);
              void session.exportAs(choice).finally(() => setBusy(false));
            }}
          >
            {t('Export')}
          </Button>
        </Row>
      }
    >
      <Stack gapPx={12}>
        <Row align="center" justify="between" gapPx={10}>
          <Text size={12}>{t('Format')}</Text>
          <Select<ExportFormat>
            size="sm"
            aria-label={t('Format')}
            items={FORMATS}
            value={format}
            onChange={setFormat}
          />
        </Row>
        {session.filters && (
          <Row align="center" justify="between" gapPx={10}>
            <Text size={12}>{t('Filter')}</Text>
            <FilterSelect book={session.filters} value={filter?.id ?? null} onChange={setFilter} />
          </Row>
        )}
        {paged && format !== 'pdf' && (
          <Row align="center" justify="between" gapPx={10}>
            <Text size={12}>{t('Resolution (pixels/inch)')}</Text>
            <Select
              size="sm"
              aria-label={t('Resolution (pixels/inch)')}
              items={DENSITIES.map((value) => ({ value: String(value), label: String(value) }))}
              value={String(dpi)}
              onChange={(value) => setDpi(Number(value))}
            />
          </Row>
        )}
        {lossy && (
          <Slider
            label={t('Quality')}
            valueLabel={`${quality} %`}
            min={5}
            max={100}
            step={1}
            value={quality}
            onChange={(value) => setQuality(Math.round(value))}
          />
        )}
        {format === 'pdf' && (
          <Toggle label={t('Require a password to open')} isOn={locked} onIsOnChange={setLocked} />
        )}
        {secret && field(t('Password'), password, setPassword)}
        {secret && field(t('Verify'), again, setAgain)}
        {differs && (
          <Text size={11} tone="critical">
            {t('The passwords do not match.')}
          </Text>
        )}
        <Text size={11} tone={typeof size === 'string' ? 'critical' : 'secondary'}>
          {typeof size === 'string'
            ? size
            : t('File size: {size}', {
                size: size === null ? '…' : formatFileSize(size, language),
              })}
        </Text>
      </Stack>
    </AlertDialog>
  );
}
