/* SPDX-License-Identifier: Apache-2.0 */

import * as React from 'react';
import {
  Box,
  Button,
  Glass,
  InputOTP,
  KgxIcon,
  REGEXP_ONLY_DIGITS,
  Row,
  Text,
  useKgxUi,
} from '@kgx/ui';
import { colorToken, corners, insets, px, rgba, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { useTranslation } from '../locale/i18n.js';
import { QuestionPanel } from '../privacy/panel.js';
import { useOptionalShell } from '../view/context.js';
import { MediaControls, useCast } from './panels.js';
import { CategorySymbol } from './targets.js';
import type { CastDeviceCategory } from './discovery.js';
import type { CastPort } from './session.js';

const DIGITS = 4;
/** Behind the question, as behind the other questions of the shell. */
const SCRIM = rgba(0, 0, 0, 0.34);
/** One place for a digit. It lets the frosted panel through, as a well in it. */
const WELL = {
  layout: { width: px(46), height: px(54) },
  material: new SolidMaterial(colorToken('glassField')),
  corners: corners(12, 'superellipse'),
} satisfies UiStyleSpec;

function Pair({
  cast,
  name,
  category,
  errors,
}: {
  readonly cast: CastPort;
  readonly name: string;
  readonly category: CastDeviceCategory;
  readonly errors: number;
}) {
  const t = useTranslation();
  const [code, set] = React.useState('');
  const [x, shift] = React.useState(0);
  const { viewport } = useKgxUi();
  const shell = useOptionalShell();
  // The list that the receiver was chosen from would lie over the question.
  React.useEffect(() => shell?.set({ bar: null }), [shell]);
  React.useEffect(() => {
    if (!errors || viewport.reducedMotion) return;
    const timers = [-7, 6, -4, 3, 0].map((v, i) => setTimeout(() => shift(v), i * 65));
    return () => timers.forEach(clearTimeout);
  }, [errors, viewport.reducedMotion]);
  return (
    <Box
      role="dialog"
      ariaLabel={t('castPin', { name })}
      dataKind="cast-pin"
      onKeyDown={(event) => {
        if (event.key === 'Escape') cast.pin();
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          zIndex: 8200,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        },
        material: new SolidMaterial(SCRIM),
        pointerEvents: 'auto',
      }}
    >
      <QuestionPanel
        style={{ layout: { width: px(312), padding: insets(24, 20, 18, 20), gap: px(16) } }}
      >
        <CategorySymbol category={category} size={34} />
        <Text size={14} weight={700} style={{ typography: { align: 'center', lineHeight: 1.32 } }}>
          {t('castPin', { name })}
        </Text>
        <Box style={{ layout: { position: 'relative', inset: { left: px(x) } } }}>
          <InputOTP
            autoFocus
            maxLength={DIGITS}
            pattern={REGEXP_ONLY_DIGITS}
            aria-label={t('castCode')}
            isInvalid={errors > 0 && code === ''}
            value={code}
            onChange={set}
            onComplete={(digits) => cast.pin(digits)}
          >
            <InputOTP.Group style={{ layout: { gap: px(8) } }}>
              {Array.from({ length: DIGITS }, (_, i) => (
                <InputOTP.Slot key={i} index={i} style={WELL} />
              ))}
            </InputOTP.Group>
          </InputOTP>
        </Box>
        {!!errors && (
          <Text role="alert" size={12} tone="critical">
            {t('castWrong')}
          </Text>
        )}
        <Button variant="secondary" size="md" onClick={() => cast.pin()}>
          {t('cancel')}
        </Button>
      </QuestionPanel>
    </Box>
  );
}
export function CastOverlay({ locked = false }: { locked?: boolean }) {
  const cast = useOptionalShell()?.ports.cast,
    s = useCast(cast),
    t = useTranslation();
  if (!cast) return null;
  if (locked)
    return s.media ? (
      <Box
        style={{
          layout: { position: 'absolute', inset: { left: px(24), bottom: px(36) }, width: px(328) },
          pointerEvents: 'auto',
        }}
      >
        <Glass paddingPx={16} radiusPx={22}>
          <MediaControls cast={cast} />
        </Glass>
      </Box>
    ) : null;
  const pairing = s.pairing,
    screen = s.screen;
  const device = s.devices.find((d) => d.id === (pairing ?? screen)?.id);
  if (!device) return null;
  const { name, category } = device;
  if (pairing)
    return <Pair key={pairing.errors} {...{ cast, name, category }} errors={pairing.errors} />;
  return screen && s.source === 'demo' ? (
    <Box
      dataKind="cast-preview"
      style={{
        layout: { position: 'absolute', inset: { right: px(18), bottom: px(90) }, width: px(228) },
        pointerEvents: 'auto',
      }}
    >
      <Glass paddingPx={12} radiusPx={18}>
        <Row gapPx={8}>
          <KgxIcon name="copy" color={colorToken('accent')} size={20} />
          <Text size={13} weight={600}>
            {name}
          </Text>
        </Row>
        <Text size={11} tone="secondary">
          {t(screen.mode === 'extend' ? 'castExtend' : 'castMirror')}
        </Text>
        <Button size="sm" onClick={() => cast.stop('screen')}>
          {t(screen.mode === 'extend' ? 'castStopExtend' : 'castStop')}
        </Button>
      </Glass>
    </Box>
  ) : null;
}
