/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { divide, dividerOf, spaceOn, type Screen } from '@kgx/spaces';
import { Box } from '@kgx/ui';
import { useShell, useShellSelector } from './context.js';
import { usePress } from './press.js';
import { useTranslation } from '../locale/i18n.js';

interface DividerPlace {
  readonly x: number;
  readonly width: number;
}

interface DividerSlice {
  readonly spaceId: string | null;
  readonly place: DividerPlace | null;
}

const sameDivider = (a: DividerSlice, b: DividerSlice): boolean =>
  a.spaceId === b.spaceId &&
  (a.place === b.place ||
    (a.place !== null &&
      b.place !== null &&
      a.place.x === b.place.x &&
      a.place.width === b.place.width));

/** Between the two windows of a split view. */
export const Divider = React.memo(function Divider({ screen }: { readonly screen: Screen }) {
  const t = useTranslation();
  const shell = useShell();
  const { spaceId, place } = useShellSelector<DividerSlice>(({ desktop }) => {
    const space = spaceOn(desktop, screen.id);
    const next = space ? dividerOf(desktop, space) : null;
    return { spaceId: space?.id ?? null, place: next ?? null };
  }, sameDivider);
  const { frame } = screen;
  const at = place ? place.x - frame.x : 0;
  const to = (x: number): void => {
    if (spaceId) shell.act((state) => divide(state, spaceId, x / frame.width));
  };
  const start = React.useRef(0);
  const pressed = React.useRef(0);
  const press = usePress({
    onPress: () => {
      const now = Date.now();
      if (now - pressed.current < 400) to(frame.width / 2);
      pressed.current = now;
    },
    onMove: ({ dx, x }) => {
      if (start.current === 0) start.current = at;
      to(start.current + x + dx);
    },
    onEnd: (travel) => {
      if (!travel && start.current !== 0) to(start.current);
      start.current = 0;
    },
  });
  if (!place) return null;
  return (
    <Box
      role="separator"
      tabIndex={0}
      ariaLabel={t('Divider')}
      ariaValueMin={0}
      ariaValueMax={100}
      ariaValueNow={Math.round((at / frame.width) * 100)}
      dataKind="split-divider"
      onKeyDown={(event) => {
        const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
        if (by === 0 || event.ctrlKey === true) return;
        event.preventDefault();
        event.stopPropagation();
        to(at + place.width / 2 + by * 24);
      }}
      {...press}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(at), top: px(0) },
          width: px(place.width),
          height: px(frame.height),
          zIndex: 4000,
        },
        cursor: 'ew-resize',
      }}
    />
  );
});
