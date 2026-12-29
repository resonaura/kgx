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
import { composeStyles } from '../../../styles/sheet.js';
import { useKgxUi } from '../../context.js';
import { Box, Pressable, Row, Stack, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { CloseButton } from '../../kit/button/close.js';
import { ProgressBar } from '../../feedback/progress.js';
import { useSay } from '../../provider/language.js';

export type DropZoneFileStatus = 'pending' | 'uploading' | 'done' | 'error';

const DropZoneFileContext = React.createContext<{
  readonly status: DropZoneFileStatus;
  readonly progress: number;
} | null>(null);

export function DropZoneFileList({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack gapPx={8} className={className} dataKind="drop-zone-file-list" style={style}>
      {children}
    </Stack>
  );
}

export function DropZoneFileItem({
  status = 'done',
  progress = 100,
  className,
  style,
  children,
}: {
  readonly status?: DropZoneFileStatus;
  readonly progress?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  return (
    <DropZoneFileContext.Provider value={{ status, progress }}>
      <Row
        align="center"
        gapPx={10}
        className={className}
        dataKind="drop-zone-file-item"
        style={composeStyles(
          {
            layout: { width: pct(100), padding: insets(10, 12) },
            material: new SolidMaterial(colorToken('card')),
            corners: corners(theme.palette.radii.field),
            border: {
              width: 1,
              style: 'solid',
              color: status === 'error' ? colorToken('critical') : colorToken('border'),
            },
          },
          style,
        )}
      >
        {children}
      </Row>
    </DropZoneFileContext.Provider>
  );
}

export function DropZoneFileFormatIcon({
  format,
  className,
  style,
}: {
  readonly format?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <Row
      align="center"
      justify="center"
      className={className}
      style={composeStyles(
        {
          layout: { width: px(32), height: px(32), flexShrink: 0 },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          corners: corners(8),
        },
        style,
      )}
    >
      {format ? (
        <Text mono size={10} weight={700} tone="accent">
          {format.slice(0, 4).toUpperCase()}
        </Text>
      ) : (
        <KgxIcon name="file" size={16} strokeWidth={1.6} />
      )}
    </Row>
  );
}

export function DropZoneFileInfo({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack
      gapPx={2}
      className={className}
      style={composeStyles({ layout: { flexGrow: 1, minWidth: px(0) } }, style)}
    >
      {children}
    </Stack>
  );
}

export function DropZoneFileName({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text
      size={13}
      weight={600}
      tone="primary"
      className={className}
      style={composeStyles({ typography: { truncate: true } }, style)}
    >
      {children}
    </Text>
  );
}

export function DropZoneFileMeta({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={11.5} tone="muted" className={className} style={style}>
      {children}
    </Text>
  );
}

export function DropZoneFileProgress({
  value,
  className,
  style,
  children,
}: {
  readonly value?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(DropZoneFileContext);
  return (
    <Box className={className} style={composeStyles({ layout: { width: pct(100) } }, style)}>
      {children ?? <ProgressBar size="sm" value={value ?? ctx?.progress ?? 0} />}
    </Box>
  );
}

export function DropZoneFileProgressTrack({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return <>{children}</>;
}

export function DropZoneFileProgressFill(): React.ReactElement | null {
  return null;
}

export function DropZoneFileRetryTrigger({
  onPress,
  className,
  style,
  children,
}: {
  readonly onPress?: () => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  return (
    <Pressable
      ariaLabel={t('Retry upload')}
      className={className}
      onActivate={onPress}
      style={composeStyles(
        {
          layout: { padding: insets(4, 8) },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: 'pointer',
        },
        style,
      )}
    >
      {children ?? (
        <Text size={12} weight={600} tone="accent">
          {t('Retry')}
        </Text>
      )}
    </Pressable>
  );
}

export function DropZoneFileRemoveTrigger({
  onPress,
  className,
  style,
}: {
  readonly onPress?: () => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const t = useSay();
  return (
    <CloseButton
      size="sm"
      aria-label={t('Remove file')}
      className={className}
      style={style}
      onPress={onPress}
    />
  );
}
