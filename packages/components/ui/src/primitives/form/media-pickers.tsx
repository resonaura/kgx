/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, FileInput, Pressable, Row, Stack, Text, TextInput } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { Button } from '../kit/button.js';
import { useControllable } from '../kit/controllable.js';
import { useSay } from '../provider/language.js';

export interface PickedMediaItem {
  readonly id: string;
  readonly name: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly file?: File;
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface PhotosPickerProps {
  readonly id?: string;
  readonly label?: React.ReactNode;
  readonly matching?: 'images' | 'videos' | 'any';
  readonly maxSelectionCount?: number;
  readonly selection?: readonly PickedMediaItem[];
  readonly defaultSelection?: readonly PickedMediaItem[];
  readonly onSelectionChange?: (items: readonly PickedMediaItem[]) => void;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

/** Media library picker button with selected item chips and removal controls, backed by `FileInput`. */
export function PhotosPicker({
  id,
  label: ownLabel,
  matching = 'images',
  maxSelectionCount = 5,
  selection: controlled,
  defaultSelection = [],
  onSelectionChange,
  disabled = false,
  className,
  style,
}: PhotosPickerProps): React.ReactElement {
  const t = useSay();
  const label = ownLabel ?? t('Choose Photo');
  const { theme } = useKgxUi();
  const [items, setItems] = useControllable<readonly PickedMediaItem[]>(
    controlled,
    defaultSelection,
    onSelectionChange,
  );
  const accept =
    matching === 'images' ? 'image/*' : matching === 'videos' ? 'video/*' : 'image/*,video/*';

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    const nextItem: PickedMediaItem = {
      id: `${file.name}-${file.size}-${Date.now()}`,
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
      file,
    };
    const next = [...items, nextItem].slice(-maxSelectionCount);
    setItems(next);
  };

  return (
    <Stack gapPx={8} className={className} dataKind="photos-picker" style={style}>
      <Box
        style={{
          layout: {
            position: 'relative',
            display: 'inline-flex',
            alignItems: 'center',
            gap: px(7),
            padding: insets(7, 12),
            overflow: 'hidden',
          },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          corners: corners(theme.palette.radii.field, 'superellipse'),
          border: { width: 1, style: 'solid', color: colorToken('border') },
          opacity: disabled ? 0.5 : 1,
          cursor: disabled ? 'default' : 'pointer',
        }}
      >
        <KgxIcon name="image" size={15} />
        <Text size={13} weight={500} tone="primary">
          {label}
        </Text>
        <FileInput
          id={id}
          accept={accept}
          disabled={disabled}
          ariaLabel={typeof label === 'string' ? label : t('Choose media')}
          onFileChange={handleFile}
          style={{
            layout: { position: 'absolute', inset: insets(0), width: pct(100), height: pct(100) },
            opacity: 0,
          }}
        />
      </Box>
      {items.length > 0 && (
        <Row gapPx={6} wrap>
          {items.map((item) => (
            <Row
              key={item.id}
              align="center"
              gapPx={6}
              style={{
                layout: { padding: insets(4, 8) },
                material: new SolidMaterial(colorToken('surface')),
                corners: corners(8),
                border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
              }}
            >
              <KgxIcon name="image" size={12} />
              <Text size={12} weight={500}>
                {item.name}
              </Text>
              <Text mono size={11} tone="muted">
                {formatByteSize(item.sizeBytes)}
              </Text>
              <Pressable
                ariaLabel={t('Remove {name}', { name: item.name })}
                onActivate={() => setItems(items.filter((x) => x.id !== item.id))}
                style={{
                  layout: { display: 'inline-flex', alignItems: 'center' },
                  material: new SolidMaterial(transparentColor),
                  border: { width: 0, style: 'none', color: transparentColor },
                  cursor: 'pointer',
                }}
              >
                <KgxIcon name="close" size={12} />
              </Pressable>
            </Row>
          ))}
        </Row>
      )}
    </Stack>
  );
}

export interface FileImporterProps {
  readonly id?: string;
  readonly label?: React.ReactNode;
  readonly allowedContentTypes?: readonly string[];
  readonly onCompletion?: (file: PickedMediaItem) => void;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

/** Structured file import trigger with accepted type hint and last-imported summary. */
export function FileImporter({
  id,
  label: ownLabel,
  allowedContentTypes = ['.json', '.txt', '.csv'],
  onCompletion,
  disabled = false,
  className,
  style,
}: FileImporterProps): React.ReactElement {
  const t = useSay();
  const label = ownLabel ?? t('Import File');
  const { theme } = useKgxUi();
  const [imported, setImported] = React.useState<PickedMediaItem | null>(null);
  const accept = allowedContentTypes.join(',');

  return (
    <Row
      align="center"
      gapPx={10}
      wrap
      className={className}
      dataKind="file-importer"
      style={style}
    >
      <Box
        style={{
          layout: {
            position: 'relative',
            display: 'inline-flex',
            alignItems: 'center',
            gap: px(7),
            padding: insets(7, 12),
            overflow: 'hidden',
          },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          corners: corners(theme.palette.radii.field, 'superellipse'),
          border: { width: 1, style: 'solid', color: colorToken('border') },
          opacity: disabled ? 0.5 : 1,
          cursor: disabled ? 'default' : 'pointer',
        }}
      >
        <KgxIcon name="upload" size={14} />
        <Text size={13} weight={500}>
          {label}
        </Text>
        <FileInput
          id={id}
          accept={accept}
          disabled={disabled}
          ariaLabel={typeof label === 'string' ? label : t('Import file')}
          onFileChange={(file) => {
            if (!file) return;
            const item: PickedMediaItem = {
              id: `${file.name}-${Date.now()}`,
              name: file.name,
              mimeType: file.type || 'application/octet-stream',
              sizeBytes: file.size,
              file,
            };
            setImported(item);
            onCompletion?.(item);
          }}
          style={{
            layout: { position: 'absolute', inset: insets(0), width: pct(100), height: pct(100) },
            opacity: 0,
          }}
        />
      </Box>
      <Text size={12} tone="muted">
        {imported
          ? `${imported.name} (${formatByteSize(imported.sizeBytes)})`
          : t('Accepts {types}', {
              types: allowedContentTypes.join(', '),
            })}
      </Text>
    </Row>
  );
}

export interface FileExporterProps {
  readonly id?: string;
  readonly label?: React.ReactNode;
  readonly defaultFilename?: string;
  readonly content: string;
  readonly mimeType?: string;
  readonly onCompletion?: (filename: string) => void;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

/** File export control with editable filename and real Blob download trigger. */
export function FileExporter({
  id,
  label: ownLabel,
  defaultFilename = 'document.txt',
  content,
  mimeType = 'text/plain;charset=utf-8',
  onCompletion,
  disabled = false,
  className,
  style,
}: FileExporterProps): React.ReactElement {
  const t = useSay();
  const label = ownLabel ?? t('Export');
  const { theme } = useKgxUi();
  const [filename, setFilename] = React.useState(defaultFilename);
  const [exported, setExported] = React.useState(false);

  const handleExport = () => {
    if (disabled) return;
    const safeName = filename.trim() || defaultFilename;
    if (
      typeof document !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof Blob !== 'undefined'
    ) {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = safeName;
      anchor.click();
      URL.revokeObjectURL(url);
    }
    setExported(true);
    setTimeout(() => setExported(false), 1600);
    onCompletion?.(safeName);
  };

  return (
    <Row
      id={id}
      align="center"
      gapPx={8}
      className={className}
      dataKind="file-exporter"
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      <TextInput
        value={filename}
        disabled={disabled}
        ariaLabel={t('Export filename')}
        onChange={setFilename}
        style={{
          layout: { flexGrow: 1, minWidth: px(0), padding: insets(6, 10) },
          material: new SolidMaterial(colorToken('surface')),
          corners: corners(theme.palette.radii.field),
          border: { width: 1, style: 'solid', color: colorToken('border') },
          typography: { size: 13 },
        }}
      />
      <Button
        size="sm"
        variant="secondary"
        disabled={disabled}
        icon={<KgxIcon name={exported ? 'check' : 'download'} size={14} />}
        onPress={handleExport}
      >
        {exported ? t('Saved') : label}
      </Button>
    </Row>
  );
}
