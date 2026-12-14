/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  mixColor,
  pct,
  SolidMaterial,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { useKgxUi } from '../../context.js';
import { Box, FileInput, Stack, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import {
  DropZoneFileFormatIcon,
  DropZoneFileInfo,
  DropZoneFileItem,
  DropZoneFileList,
  DropZoneFileMeta,
  DropZoneFileName,
  DropZoneFileProgress,
  DropZoneFileProgressFill,
  DropZoneFileProgressTrack,
  DropZoneFileRemoveTrigger,
  DropZoneFileRetryTrigger,
  type DropZoneFileStatus,
} from './drop-zone-files.js';

export {
  DropZoneFileFormatIcon,
  DropZoneFileInfo,
  DropZoneFileItem,
  DropZoneFileList,
  DropZoneFileMeta,
  DropZoneFileName,
  DropZoneFileProgress,
  DropZoneFileProgressFill,
  DropZoneFileProgressTrack,
  DropZoneFileRemoveTrigger,
  DropZoneFileRetryTrigger,
  type DropZoneFileStatus,
};

interface DropZoneCtx {
  readonly isDragging: boolean;
  readonly isDisabled: boolean;
  readonly accept?: string;
  readonly multiple: boolean;
  readonly onFiles?: (files: readonly File[]) => void;
}

const DropZoneContext = React.createContext<DropZoneCtx | null>(null);

export interface DropZoneProps {
  readonly id?: string;
  readonly accept?: string;
  readonly multiple?: boolean;
  readonly isDisabled?: boolean;
  readonly onSelect?: (files: FileList | readonly File[]) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly render?: (
    props: DropZoneProps,
    state: { readonly isDropTarget: boolean; readonly isDisabled: boolean },
  ) => React.ReactElement;
  readonly children?: React.ReactNode;
}

function DropZoneRoot(props: DropZoneProps): React.ReactElement {
  const {
    id,
    accept,
    multiple = false,
    isDisabled = false,
    onSelect,
    className,
    style,
    render,
    children,
  } = props;
  const [isDragging, setIsDragging] = React.useState(false);

  const handleFiles = React.useCallback(
    (files: readonly File[]) => {
      if (!isDisabled && files.length > 0) onSelect?.(files);
    },
    [isDisabled, onSelect],
  );

  if (render) {
    return (
      <DropZoneContext.Provider
        value={{ isDragging, isDisabled, accept, multiple, onFiles: handleFiles }}
      >
        {render(props, { isDropTarget: isDragging, isDisabled })}
      </DropZoneContext.Provider>
    );
  }

  return (
    <DropZoneContext.Provider
      value={{ isDragging, isDisabled, accept, multiple, onFiles: handleFiles }}
    >
      <Stack
        id={id}
        gapPx={10}
        className={className}
        dataKind="drop-zone"
        onDragOver={(ev) => {
          ev.preventDefault();
          if (!isDisabled) setIsDragging(true);
        }}
        onDrop={(ev) => {
          ev.preventDefault();
          setIsDragging(false);
          if (isDisabled) return;
          const dropped = Array.from(ev.dataTransfer?.files ?? []);
          handleFiles(multiple ? dropped : dropped.slice(0, 1));
        }}
        style={composeStyles({ layout: { width: pct(100) } }, style)}
      >
        {children}
      </Stack>
    </DropZoneContext.Provider>
  );
}

export function DropZoneArea({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const dz = React.useContext(DropZoneContext);
  return (
    <Stack
      align="center"
      justify="center"
      gapPx={8}
      className={className}
      dataKind="drop-zone-area"
      style={composeStyles(
        {
          layout: { width: pct(100), padding: insets(24, 16) },
          material: new SolidMaterial(
            dz?.isDragging
              ? mixColor(colorToken('surfaceSecondary'), colorToken('accent'), 0.1)
              : colorToken('surfaceSecondary'),
          ),
          corners: corners(theme.palette.radii.card),
          border: {
            width: 1.5,
            style: 'dashed',
            color: dz?.isDragging ? colorToken('accent') : colorToken('border'),
          },
          opacity: dz?.isDisabled ? 0.5 : 1,
        },
        style,
      )}
    >
      {children}
    </Stack>
  );
}

export function DropZoneIcon({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      ariaHidden
      className={className}
      style={composeStyles({ typography: { color: colorToken('accent') } }, style)}
    >
      {children ?? <KgxIcon name="upload" size={24} strokeWidth={1.6} />}
    </Box>
  );
}

export function DropZoneLabel({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={14} weight={600} tone="primary" className={className} style={style}>
      {children}
    </Text>
  );
}

export function DropZoneDescription({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={12.5} tone="muted" className={className} style={style}>
      {children}
    </Text>
  );
}

export function DropZoneInput({
  accept,
}: {
  readonly accept?: string;
  readonly multiple?: boolean;
}): React.ReactElement {
  const dz = React.useContext(DropZoneContext);
  return (
    <FileInput
      accept={accept ?? dz?.accept}
      disabled={dz?.isDisabled}
      onFileChange={(file) => {
        if (file) dz?.onFiles?.([file]);
      }}
    />
  );
}

export function DropZoneTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const dz = React.useContext(DropZoneContext);
  return (
    <Box
      className={className}
      dataKind="drop-zone-trigger"
      style={composeStyles({ layout: { position: 'relative', display: 'inline-flex' } }, style)}
    >
      {children}
      <Box style={{ layout: { position: 'absolute', inset: insets(0) }, opacity: 0 }}>
        <FileInput
          accept={dz?.accept}
          disabled={dz?.isDisabled}
          onFileChange={(file) => {
            if (file) dz?.onFiles?.([file]);
          }}
        />
      </Box>
    </Box>
  );
}

export const DropZone = Object.assign(DropZoneRoot, {
  Area: DropZoneArea,
  Icon: DropZoneIcon,
  Label: DropZoneLabel,
  Description: DropZoneDescription,
  Input: DropZoneInput,
  Trigger: DropZoneTrigger,
  FileList: DropZoneFileList,
  FileItem: DropZoneFileItem,
  FileFormatIcon: DropZoneFileFormatIcon,
  FileInfo: DropZoneFileInfo,
  FileName: DropZoneFileName,
  FileMeta: DropZoneFileMeta,
  FileProgress: DropZoneFileProgress,
  FileProgressTrack: DropZoneFileProgressTrack,
  FileProgressFill: DropZoneFileProgressFill,
  FileRetryTrigger: DropZoneFileRetryTrigger,
  FileRemoveTrigger: DropZoneFileRemoveTrigger,
});
