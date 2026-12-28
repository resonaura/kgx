/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { KgxIcon, Pressable, Row, Text, useKeyStyle } from '@kgx/ui';
import { acceleratorFromKeyEvent, formatAccelerator } from './defaults.js';
import type { ShortcutConflict } from './types.js';
import { useLocalize, useTranslation } from '../locale/i18n.js';

export interface KeyRecorderPillProps {
  readonly accelerator: string | null;
  readonly recording: boolean;
  readonly conflict?: ShortcutConflict;
  readonly onStartRecord: () => void;
  readonly onCommit: (accelerator: string) => void;
  readonly onCancel: () => void;
  readonly onClear: () => void;
}

export function KeyRecorderPill({
  accelerator,
  recording,
  conflict,
  onStartRecord,
  onCommit,
  onCancel,
  onClear,
}: KeyRecorderPillProps): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const keyStyle = useKeyStyle();
  const lastClickRef = React.useRef(0);

  const handlePress = (): void => {
    const now = Date.now();
    if (now - lastClickRef.current < 420) {
      lastClickRef.current = 0;
      onStartRecord();
    } else {
      lastClickRef.current = now;
    }
  };

  const handleKeyDown = (event: HostKeyEvent): void => {
    if (!recording) {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onStartRecord();
      }
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') {
      onCancel();
      return;
    }
    if (event.key === 'Backspace' || event.key === 'Delete') {
      onClear();
      return;
    }
    const recorded = acceleratorFromKeyEvent(event);
    if (recorded) onCommit(recorded);
  };

  const label = recording
    ? t('Press shortcut…')
    : accelerator
      ? formatAccelerator(accelerator, keyStyle)
      : t('None');

  return (
    <Row gapPx={6} align="center" style={{ layout: { flexShrink: 0 } }}>
      {conflict && !recording && (
        <Row
          gapPx={4}
          align="center"
          dataKind="shortcut-conflict-badge"
          style={{
            layout: { padding: insets(2, 6) },
            corners: corners(8, 'round'),
            material: new SolidMaterial(colorToken('warning', 0.18)),
          }}
        >
          <KgxIcon name="warning" size={12} color={colorToken('warning')} />
          <Text size={11} weight={500} style={{ typography: { color: colorToken('warning') } }}>
            {t('Conflicts with {name}', { name: localize(conflict.labels[0] ?? '') })}
          </Text>
        </Row>
      )}
      <Pressable
        ariaLabel={
          recording
            ? t(
                'Recording shortcut. Press new key combination, Escape to cancel, Backspace to clear.',
              )
            : t('Shortcut {keys}. Double-click to edit.', { keys: label })
        }
        dataKind="shortcut-recorder-pill"
        onActivate={handlePress}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          if (recording) onCancel();
        }}
        style={{
          layout: {
            minWidth: px(88),
            height: px(26),
            padding: insets(0, 10),
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'center',
          },
          corners: corners(8, 'round'),
          material: new SolidMaterial(
            recording ? colorToken('accent', 0.2) : colorToken('controlFill'),
          ),
          border: {
            width: 1,
            style: 'solid',
            color: recording
              ? colorToken('accent')
              : conflict
                ? colorToken('warning')
                : colorToken('borderSubtle'),
          },
          cursor: 'pointer',
          selectNone: true,
        }}
      >
        <Text
          size={12}
          weight={600}
          style={{
            typography: {
              color: recording
                ? colorToken('accent')
                : accelerator
                  ? colorToken('textPrimary')
                  : colorToken('textSecondary'),
              whiteSpace: 'nowrap',
            },
          }}
        >
          {label}
        </Text>
      </Pressable>
    </Row>
  );
}
