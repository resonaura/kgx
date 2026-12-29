/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type ColorValue,
} from '@kgx/ir';
import { Box, KgxUiThemeScope, Pressable, Row, Text, WindowControls } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import type { ProgramWindow } from '../../host.js';
import { FormatBar } from '../../mail/view/format.js';
import { inkColor } from '../../notes/editor/look.js';
import { withMark } from '../../notes/text/runs.js';
import { chosenMarks, restyle } from '../../notes/text/style.js';
import { INKS, type Ink } from '../../notes/text/types.js';
import type { Writer } from '../../notes/text/writer.js';
import { useStickies } from '../app.js';
import { PAPERS } from '../library/types.js';
import { INK_NAMES, PAPER_NAMES } from '../names.js';
import type { Panel, StickiesSession } from '../session.js';
import { hueOf } from './paper.js';

export const PANEL_SIZE = {
  fonts: { width: 580, height: 84 },
  colors: { width: 320, height: 176 },
} as const satisfies Readonly<Record<Panel, { width: number; height: number }>>;

function Swatch({
  label,
  color,
  on,
  onPress,
}: {
  readonly label: string;
  readonly color: ColorValue;
  readonly on: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      role="radio"
      ariaChecked={on}
      ariaLabel={label}
      title={label}
      onActivate={onPress}
      style={{
        layout: { width: px(22), height: px(22), flexShrink: 0 },
        corners: corners(11, 'round'),
        material: new SolidMaterial(color),
        border: { width: 2.5, style: 'solid', color: on ? colorToken('accent') : transparentColor },
      }}
    />
  );
}

function Swatches({
  label,
  children,
}: {
  readonly label: string;
  readonly children: React.ReactNode;
}) {
  return (
    <Box
      role="radiogroup"
      ariaLabel={label}
      style={{ layout: { display: 'flex', direction: 'column', gap: px(6) } }}
    >
      <Text size={11.5} weight={500} tone="secondary">
        {label}
      </Text>
      <Row gapPx={7}>{children}</Row>
    </Box>
  );
}

function Colors({
  session,
  writer,
}: {
  readonly session: StickiesSession;
  readonly writer: Writer;
}) {
  const t = useTranslation();
  const { draft } = React.useSyncExternalStore(writer.subscribe, writer.state, writer.state);
  const { ink } = chosenMarks(draft);
  const paper = session.sticky()?.paper;
  // The letters are on light paper in the dark too.
  const paint = (one: Ink | undefined): void =>
    writer.act((now) => restyle(now, (marks) => withMark(marks, 'ink', one)));
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          gap: px(14),
          padding: insets(6, 16, 14, 16),
        },
      }}
    >
      <Swatches label={t('Note')}>
        {PAPERS.map((one) => (
          <Swatch
            key={one}
            label={t(PAPER_NAMES[one])}
            color={hueOf(one)}
            on={one === paper}
            onPress={() => session.paint(one)}
          />
        ))}
      </Swatches>
      <Swatches label={t('Text Color')}>
        <KgxUiThemeScope mode="light">
          <Swatch
            label={t('Automatic')}
            color={colorToken('textPrimary')}
            on={ink === undefined}
            onPress={() => paint(undefined)}
          />
        </KgxUiThemeScope>
        {INKS.map((one) => (
          <Swatch
            key={one}
            label={t(INK_NAMES[one])}
            color={inkColor(one)}
            on={one === ink}
            onPress={() => paint(one)}
          />
        ))}
      </Swatches>
    </Box>
  );
}

/** Letters or colors for the note that had the keyboard last. */
export function StickyPanel({
  window,
  session,
  which,
}: {
  readonly window: ProgramWindow;
  readonly session: StickiesSession;
  readonly which: Panel;
}): React.ReactElement {
  const t = useTranslation();
  const { view } = useStickies(session);
  const writer = view.active === null ? undefined : session.writer(view.active);
  const { controls } = window;
  return (
    <Box
      dataKind="sticky-panel"
      style={{
        layout: { display: 'flex', direction: 'column', width: pct(100), height: pct(100) },
        material: new SolidMaterial(colorToken('surface')),
      }}
    >
      <Row
        align="center"
        gapPx={10}
        style={{ layout: { height: px(38), padding: insets(0, 14), flexShrink: 0 } }}
      >
        {controls && <WindowControls {...controls} closeOnly />}
        <Text size={13} weight={600} tone="primary">
          {t(which === 'fonts' ? 'Fonts' : 'Colors')}
        </Text>
      </Row>
      {!writer ? (
        <Text size={12.5} tone="secondary" style={{ layout: { padding: insets(4, 16) } }}>
          {t('Choose a note first.')}
        </Text>
      ) : which === 'fonts' ? (
        <FormatBar writer={writer} size={14} onBack={() => undefined} />
      ) : (
        <Colors session={session} writer={writer} />
      )}
    </Box>
  );
}
