/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Row, Section, Stack, Text } from '@kgx/ui';
import type { AppsPort, DesktopPorts } from '../../core/ports.js';
import type { MediaPrivacyPort, PrivacyPort } from '../../privacy/ports.js';
import {
  isEntryAllowed,
  PRIVACY_CATEGORIES,
  type PrivacyCategoryId,
  type PrivacyCategorySpec,
  type TccEntry,
} from '../../privacy/types.js';
import { usePort } from '../../view/context.js';
import { NavRow } from '../navigation.js';
import { PrivacyCategoryDetail } from './detail.js';
import { PrivacyTestbenchSection } from './testbench.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';

export type PrivacyApps = Pick<AppsPort, 'state' | 'subscribe' | 'quit' | 'launch'>;
/** What the pages need. Settings may be a program of its own, to which the shell lends this. */
export interface PrivacyPorts {
  readonly privacy: Pick<
    PrivacyPort,
    | 'state'
    | 'subscribe'
    | 'setPermission'
    | 'removePermission'
    | 'setIndicatorsOnExternalDisplays'
    | 'authenticate'
  >;
  readonly apps: PrivacyApps;
  readonly mediaPrivacy?: MediaPrivacyPort;
  /** Whether it is the password of the person. */
  readonly verify?: ((password: string) => Promise<boolean>) | undefined;
}

export interface PrivacySecurityPageProps {
  readonly ports: PrivacyPorts;
  /** There to try the questions out, where that is possible. */
  readonly bench?: DesktopPorts;
  readonly go: (page: string) => void;
}

function countForCategory(entries: readonly TccEntry[], categoryId: PrivacyCategoryId): number {
  if (categoryId === 'files-and-folders') {
    const clients = new Set(
      entries
        .filter((e) => e.service.startsWith('files:') && isEntryAllowed(e))
        .map((e) => e.client),
    );
    return clients.size;
  }
  if (categoryId === 'screen-recording') {
    return entries.filter(
      (e) =>
        (e.service === 'screen-recording' || e.service === 'system-audio-only') &&
        isEntryAllowed(e),
    ).length;
  }
  return entries.filter((e) => e.service === categoryId && isEntryAllowed(e)).length;
}

function CategoryRow({
  spec,
  allowedCount,
  onOpen,
}: {
  readonly spec: PrivacyCategorySpec;
  readonly allowedCount: number;
  readonly onOpen: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  return (
    <Pressable
      ariaLabel={localize(spec.title)}
      onActivate={onOpen}
      style={{ layout: { padding: insets(5, 4) }, corners: corners(8) }}
    >
      <Row justify="between" align="center" gapPx={10}>
        <Row align="center" gapPx={10} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
          <Box
            style={{
              layout: {
                width: px(24),
                height: px(24),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              },
              corners: corners(6, 'superellipse'),
              material: new SolidMaterial(colorToken(spec.tint)),
            }}
          >
            <KgxIcon name={spec.icon} size={13} color={colorToken('accentForeground')} />
          </Box>
          <Text size={13} weight={500} style={{ typography: { truncate: true } }}>
            {localize(spec.title)}
          </Text>
        </Row>
        <Row align="center" gapPx={6} style={{ layout: { flexShrink: 0 } }}>
          {allowedCount > 0 && (
            <Text size={12} tone="secondary">
              {allowedCount === 1 ? t('1 app') : t('{count} apps', { count: allowedCount })}
            </Text>
          )}
          <KgxIcon name="chevron-right" size={14} color={colorToken('textMuted')} />
        </Row>
      </Row>
    </Pressable>
  );
}

/**
 * Full macOS Sequoia `Settings -> Privacy & Security` grouped list & category detail view.
 */
export function PrivacySecurityPage({
  ports,
  bench,
  go,
}: PrivacySecurityPageProps): React.ReactElement {
  const t = useTranslation();
  const { privacy } = ports;
  const state = usePort(privacy);
  const [selected, setSelected] = React.useState<PrivacyCategoryId | null>(
    () => state.focusTarget?.category ?? null,
  );
  const [highlightClient, setHighlightClient] = React.useState<string | undefined>(
    () => state.focusTarget?.client,
  );
  const lastFocusAt = React.useRef<number>(state.focusTarget?.at ?? 0);

  React.useEffect(() => {
    const focus = state.focusTarget;
    if (focus && focus.at !== lastFocusAt.current) {
      lastFocusAt.current = focus.at;
      setSelected(focus.category);
      setHighlightClient(focus.client);
    }
  }, [state.focusTarget]);

  if (selected !== null) {
    return (
      <PrivacyCategoryDetail
        categoryId={selected}
        highlightClient={highlightClient}
        ports={ports}
        onBack={() => {
          setSelected(null);
          setHighlightClient(undefined);
        }}
      />
    );
  }

  const personal = PRIVACY_CATEGORIES.filter((c) => c.group === 'personal');
  const hardware = PRIVACY_CATEGORIES.filter((c) => c.group === 'hardware');
  const system = PRIVACY_CATEGORIES.filter((c) => c.group === 'system');

  const renderGroup = (items: readonly PrivacyCategorySpec[]): React.ReactElement => (
    <Stack gapPx={2}>
      {items.map((spec) => (
        <CategoryRow
          key={spec.id}
          spec={spec}
          allowedCount={countForCategory(state.entries, spec.id)}
          onOpen={() => {
            setHighlightClient(undefined);
            setSelected(spec.id);
          }}
        />
      ))}
    </Stack>
  );

  return (
    <>
      <Section header={t('Privacy')}>{renderGroup(personal)}</Section>
      <Section header={t('Hardware & Network')}>{renderGroup(hardware)}</Section>
      <Section header={t('System & Files')}>{renderGroup(system)}</Section>
      <Section header={t('Security')}>
        <NavRow id="Biometrics" go={go} />
      </Section>
      {bench && <PrivacyTestbenchSection ports={bench} />}
    </>
  );
}
