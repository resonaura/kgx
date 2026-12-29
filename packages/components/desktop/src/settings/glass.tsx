/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, px } from '@kgx/ir';
import {
  Box,
  Button,
  ButtonGroup,
  SearchField,
  KgxIcon,
  Row,
  Slider,
  Stack,
  Text,
  WallpaperSurface,
  type ResolvedWallpaper,
} from '@kgx/ui';
import { useTranslation } from '../locale/i18n.js';

export function GlassPreview({
  wallpaper,
  strength,
  change,
}: {
  wallpaper: ResolvedWallpaper;
  strength: number;
  change: (value: number) => void;
}) {
  const t = useTranslation();
  return (
    <Row
      gapPx={12}
      style={{ layout: { alignItems: 'start', justifyContent: 'between', padding: insets(8, 0) } }}
    >
      <Text size={13}>{t('liquid')}</Text>
      <Stack gapPx={6} style={{ layout: { width: px(284), flexShrink: 1, minWidth: px(0) } }}>
        <Box
          dataKind="glass-preview"
          inert
          ariaHidden
          style={{
            layout: { height: px(180), position: 'relative', overflow: 'hidden' },
            corners: corners(16, 'round'),
          }}
        >
          <WallpaperSurface wallpaper={wallpaper} thumbnail transitionMs={0} />
          <Row
            gapPx={7}
            style={{
              layout: { position: 'absolute', inset: { left: px(8), right: px(8), top: px(8) } },
            }}
          >
            <ButtonGroup variant="glass" hideSeparator>
              <Button aria-label={t('Sharing')} icon={<KgxIcon name="share" size={16} />} />
              <Button aria-label={t('Options…')}>•••</Button>
            </ButtonGroup>
            <Button
              variant="glass"
              aria-label={t('Windows')}
              icon={<KgxIcon name="layers" size={16} />}
            />
            <Box style={{ layout: { minWidth: px(0), flexGrow: 1, flexShrink: 1 } }}>
              <SearchField fullWidth readOnly aria-label={t('search')} placeholder={t('search')} />
            </Box>
          </Row>
        </Box>
        <Slider
          label={t('liquid')}
          min={0}
          max={1}
          step={0.01}
          value={strength}
          onChange={change}
          minLabel={t('glassClear')}
          maxLabel={t('Tinted')}
        />
      </Stack>
    </Row>
  );
}
