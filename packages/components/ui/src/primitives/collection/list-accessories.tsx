/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, mixColor, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Badge } from '../display/badge-chip.js';
import { Box, Row, Text } from '../elements.js';
import { useEditMode } from '../form/editing-controls.js';
import { KgxIcon } from '../icons/lucide.js';
import type { IconSource } from '../icons/types.js';
import { Button } from '../kit/button.js';
import { normalizeSystemIcon } from '../layout/style-context.js';
import { KgxSpinner } from '../spinner.js';
import { useSay } from '../provider/language.js';

export type ListRowAccessory = 'none' | 'disclosure' | 'checkmark';

/** Refreshable bar for `List`, handling sync or async refresh handlers cleanly. */
export function ListRefreshBar({
  onRefresh,
  isRefreshing: controlledRefreshing,
  refreshLabel: ownRefreshLabel,
}: {
  readonly onRefresh: () => Promise<void> | void;
  readonly isRefreshing?: boolean;
  readonly refreshLabel?: string;
}): React.ReactElement {
  const t = useSay();
  const refreshLabel = ownRefreshLabel ?? t('Refresh');
  const [pending, setPending] = React.useState(false);
  const active = controlledRefreshing ?? pending;

  const trigger = () => {
    if (active) return;
    const res = onRefresh();
    if (res && typeof (res as Promise<void>).then === 'function') {
      setPending(true);
      void Promise.resolve(res).finally(() => setPending(false));
    }
  };

  return (
    <Row
      align="center"
      justify="between"
      gapPx={8}
      dataKind="list-refresh-bar"
      style={{
        layout: { width: pct(100) },
      }}
    >
      <Row align="center" gapPx={6}>
        {active ? (
          <KgxSpinner size="sm" />
        ) : (
          <KgxIcon name="refresh" size={13} color={colorToken('textMuted')} />
        )}
        <Text size={12} tone="muted">
          {active ? t('Updating…') : refreshLabel}
        </Text>
      </Row>
      <Button size="sm" variant="ghost" isDisabled={active} onPress={trigger}>
        {active ? t('Syncing') : t('Reload')}
      </Button>
    </Row>
  );
}

/** Leading edit-mode delete action and optional tinted icon slot for `ListRow`. */
export function ListRowLeading({
  icon,
  onDelete,
  deleteLabel: ownDeleteLabel,
}: {
  readonly icon?: IconSource;
  readonly onDelete?: () => void;
  readonly deleteLabel?: string;
}): React.ReactElement | null {
  const t = useSay();
  const deleteLabel = ownDeleteLabel ?? t('Delete item');
  const edit = useEditMode();
  const showDelete = Boolean(onDelete) && edit.mode === 'active';
  if (!showDelete && icon === undefined) return null;

  return (
    <Row align="center" gapPx={8} style={{ layout: { flexShrink: 0 } }}>
      {showDelete && (
        <Button
          size="sm"
          variant="danger-soft"
          isIconOnly
          aria-label={deleteLabel}
          onPress={onDelete}
          style={{
            corners: corners(999, 'round'),
            layout: { width: px(22), height: px(22) },
          }}
        >
          <KgxIcon name="minus" size={12} />
        </Button>
      )}
      {icon !== undefined && (
        <Box
          ariaHidden
          style={{
            layout: {
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(26),
              height: px(26),
              flexShrink: 0,
            },
            material: new SolidMaterial(mixColor(transparentColor, colorToken('accent'), 0.14)),
            corners: corners(7, 'superellipse', 1.2),
            typography: { color: colorToken('accent') },
          }}
        >
          <KgxIcon icon={normalizeSystemIcon(icon)} size={14} />
        </Box>
      )}
    </Row>
  );
}

/** Trailing badge, disclosure chevron/checkmark, and edit-mode reorder grip for `ListRow`. */
export function ListRowTrailing({
  badge,
  accessory = 'none',
  showReorderGrip = false,
  trailing,
}: {
  readonly badge?: string | number;
  readonly accessory?: ListRowAccessory;
  readonly showReorderGrip?: boolean;
  readonly trailing?: React.ReactNode;
}): React.ReactElement | null {
  const edit = useEditMode();
  const showGrip = showReorderGrip && edit.mode === 'active';
  if (badge === undefined && accessory === 'none' && !showGrip && trailing === undefined) {
    return null;
  }

  return (
    <Row align="center" gapPx={8} style={{ layout: { flexShrink: 0 } }}>
      {trailing}
      {badge !== undefined && (
        <Badge size="sm" variant="soft" color="accent">
          {badge}
        </Badge>
      )}
      {accessory === 'checkmark' && <KgxIcon name="check" size={14} color={colorToken('accent')} />}
      {accessory === 'disclosure' && (
        <Box ariaHidden style={{ opacity: 0.55 }}>
          <KgxIcon name="chevron-right" size={14} color={colorToken('textMuted')} />
        </Box>
      )}
      {showGrip && (
        <Box ariaHidden style={{ opacity: 0.45 }}>
          <KgxIcon name="menu" size={14} color={colorToken('textMuted')} />
        </Box>
      )}
    </Row>
  );
}
