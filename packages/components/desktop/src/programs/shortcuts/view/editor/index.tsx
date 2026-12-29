/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Divider, ScrollView, SegmentedControl, Text } from '@kgx/ui';
import { useTranslation } from '../../../../locale/i18n.js';
import { actionOf } from '../../actions/index.js';
import { depthsOf, moved } from '../../library/steps.js';
import type { Shortcut } from '../../library/types.js';
import type { ShortcutsLook, ShortcutsSession } from '../../session.js';
import { Empty, Face, useLook } from '../parts.js';
import { Drop, Pulled, PullGround } from '../pull.js';
import { Details } from './details.js';
import { ActionLibrary, PULLED_ACTION } from './library.js';
import { Result } from './result.js';
import { StepCard } from './step.js';

const PANEL = 268;
const INDENT = 20;

/** The line from one step to the next. */
function Thread({ lit }: { readonly lit: boolean }): React.ReactElement {
  return (
    <Box
      ariaHidden
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          justifyContent: 'center',
          width: pct(100),
          height: px(10),
        },
        pointerEvents: 'none',
      }}
    >
      <Box
        style={{
          layout: { width: px(2), height: px(10) },
          corners: corners(1),
          material: new SolidMaterial(colorToken(lit ? 'accent' : 'textPrimary', lit ? 1 : 0.14)),
        }}
      />
    </Box>
  );
}

function Ghost({
  session,
  id,
}: {
  readonly session: ShortcutsSession;
  readonly id: string;
}): React.ReactElement | null {
  const t = useTranslation();
  const action = actionOf(
    id.startsWith(PULLED_ACTION)
      ? id.slice(PULLED_ACTION.length)
      : (session.steps.find((one) => one.id === id)?.action ?? ''),
  );
  return action ? (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(8),
          height: px(34),
          padding: insets(0, 12, 0, 8),
        },
        corners: corners(11, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('surfaceElevated')),
        border: { width: 1, style: 'solid', color: colorToken('accent') },
      }}
    >
      <Face glyph={action.glyph} hue={action.hue} size={20} />
      <Text size={13} weight={600}>
        {t(action.name)}
      </Text>
    </Box>
  ) : null;
}

/** The steps of a shortcut, and beside them all that can be added. */
export function Editor({
  session,
  shortcut,
  width,
}: {
  readonly session: ShortcutsSession;
  readonly shortcut: Shortcut;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const { panel, going: all } = useLook(session);
  const { steps, id } = shortcut;
  const going = all.get(id);
  const depths = depthsOf(steps);
  const drop =
    (at: number) =>
    (ids: readonly string[]): void => {
      for (const one of ids) {
        if (one.startsWith(PULLED_ACTION)) session.insert(one.slice(PULLED_ACTION.length), at);
        else session.edit((before) => moved(before, one, at));
      }
    };
  const running = going?.state === 'running' ? steps.findIndex((one) => one.id === going.step) : -1;
  const wide = width >= PANEL + 340;
  return (
    <PullGround ghost={(one) => <Ghost session={session} id={one} />}>
      <ScrollView style={{ layout: { flexGrow: 1, width: px(0), minHeight: px(0) } }}>
        <Box
          role="list"
          ariaLabel={t('Actions')}
          style={{
            layout: {
              display: 'flex',
              direction: 'column',
              width: pct(100),
              minHeight: pct(100),
              padding: insets(6, 20, 28, 20),
            },
          }}
        >
          {steps.length === 0 && (
            <Empty
              glyph="spark"
              title={t('Add Actions')}
              text={t(
                'Press an action in the list, or pull it here. They run from top to bottom, and each can use what those before it gave.',
              )}
            />
          )}
          {steps.map((step, at) => (
            <Box
              key={step.id}
              role="listitem"
              dataKind="shortcut-step"
              style={{
                layout: { padding: insets(0, 0, 0, (depths[at] ?? 0) * INDENT), width: pct(100) },
              }}
            >
              {at > 0 && <Thread lit={running >= at} />}
              <Drop id={`at:${at}`} mark="above" onDrop={drop(at)}>
                {step.part === undefined ? (
                  <Pulled id={step.id}>
                    <StepCard session={session} step={step} at={at} steps={steps} going={going} />
                  </Pulled>
                ) : (
                  <StepCard session={session} step={step} at={at} steps={steps} going={going} />
                )}
              </Drop>
            </Box>
          ))}
          <Drop id="at:end" mark="above" onDrop={drop(steps.length)}>
            <Box style={{ layout: { width: pct(100), minHeight: px(70) } }}>
              <Result session={session} id={id} />
            </Box>
          </Drop>
        </Box>
      </ScrollView>
      {wide && <Divider orientation="vertical" />}
      {wide && (
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'column',
              gap: px(8),
              width: px(PANEL),
              flexShrink: 0,
              minHeight: px(0),
              padding: insets(6, 0, 0, 0),
            },
          }}
        >
          <Box style={{ layout: { padding: insets(0, 10), flexShrink: 0 } }}>
            <SegmentedControl<ShortcutsLook['panel']>
              aria-label={t('Panel')}
              size="sm"
              value={panel}
              items={[
                { value: 'actions', label: t('Actions') },
                { value: 'details', label: t('Details') },
              ]}
              onChange={(next) => session.set({ panel: next })}
            />
          </Box>
          {panel === 'actions' ? (
            <ActionLibrary session={session} />
          ) : (
            <Details session={session} shortcut={shortcut} />
          )}
        </Box>
      )}
    </PullGround>
  );
}
