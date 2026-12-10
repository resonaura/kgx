/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * Reads the previewed theme's resolution. Mounted inside the preview provider so it sees that
 * theme, and re-scoped to the neutral Base theme for its own chrome.
 */

import { useState } from 'react';
import {
  Box,
  Button,
  HausBadge,
  Sidebar,
  SidebarContent,
  HausSelect,
  HausUiProvider,
  Row,
  SegmentedControl,
  Stack,
  Text,
  useHausUi,
} from '@kgx/ui';
import { base } from '@kgx/theme-base';
import type { Variant } from './preview.js';
import * as chrome from './chrome.js';
import { coverage, type Source } from './coverage.js';

const SOURCE_LABEL: Readonly<Record<Source, string>> = { own: 'own', base: 'base', none: 'kit' };

type View = 'slots' | 'coverage' | 'tokens';
const components = [
  { id: 'button', name: 'Button', slots: ['root', 'surface', 'label', 'leading', 'decoration'] },
  { id: 'card', name: 'Card', slots: ['surface', 'decoration'] },
  { id: 'input', name: 'Input', slots: ['field', 'placeholder', 'decoration'] },
  { id: 'dialog', name: 'Dialog', slots: ['backdrop', 'surface', 'title', 'decoration'] },
] as const;
const componentOptions = components.map(({ id, name }) => ({ value: id, label: name }));

export function Inspector({
  variant,
  settings,
  chromeMode,
}: {
  readonly variant: Variant;
  readonly settings: Readonly<Record<string, string | boolean>>;
  readonly chromeMode: 'light' | 'dark';
}) {
  const resolved = useHausUi().design?.resolved;
  const [view, setView] = useState<View>('slots');
  const [componentId, setComponentId] = useState<string>('button');
  if (!resolved) return null;

  const target = components.find(({ id }) => id === componentId) ?? components[0];
  const component = resolved.component(target.id);
  const query =
    target.id === 'button' ? component.select({ variant, tone: 'default', size: 'md' }) : {};
  const slots = [...new Set([...target.slots, ...component.slotNames()])].map((name) => ({
    name,
    resolution: component.slot(name, query),
  }));
  const facts = [
    ['Palette', resolved.paletteId],
    ['Material', resolved.materialPolicyId ?? '—'],
    ['Variant', resolved.variant ?? '—'],
  ] as const;

  function download() {
    if (!resolved) return;
    const json = JSON.stringify(
      {
        settings: { ...settings, component: target.id, buttonVariant: variant },
        theme: resolved.inspect(),
        slots: slots.map(({ name, resolution }) => ({
          name,
          state: resolution.state,
          ...('from' in resolution ? { from: resolution.from } : {}),
          ...(resolution.state === 'bound' ? { kind: resolution.binding.kind } : {}),
        })),
      },
      null,
      2,
    );
    const url = URL.createObjectURL(new Blob([json + '\n'], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${resolved.theme.id}-theme.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  return (
    <HausUiProvider design={base} mode={chromeMode}>
      <Sidebar side="end" collapsible="none" aria-label="Inspector">
        <SidebarContent>
          <Stack gapPx={14} paddingPx={12}>
            <Text weight={600}>Inspector</Text>
            {facts.map(([label, value]) => (
              <Row key={label} justify="between">
                <Text size={12} tone="secondary">
                  {label}
                </Text>
                <Text size={12} mono>
                  {value}
                </Text>
              </Row>
            ))}
            <SegmentedControl<View>
              aria-label="Inspector view"
              size="sm"
              value={view}
              onChange={setView}
              items={[
                { value: 'slots', label: 'Slots' },
                { value: 'coverage', label: 'Coverage' },
                { value: 'tokens', label: 'Tokens' },
              ]}
            />
            {view === 'slots' ? (
              <Stack gapPx={8}>
                <HausSelect
                  aria-label="Component"
                  value={componentId}
                  options={componentOptions}
                  onChange={setComponentId}
                />
                {slots.map(({ name, resolution }) => (
                  <Stack key={name} gapPx={2}>
                    <Row justify="between">
                      <Text size={12} mono>
                        {name}
                      </Text>
                      <Text size={12} tone="secondary">
                        {resolution.state === 'bound' ? resolution.binding.kind : resolution.state}
                      </Text>
                    </Row>
                    {'from' in resolution ? (
                      <Text size={11} tone="muted">
                        {resolution.from}
                      </Text>
                    ) : null}
                  </Stack>
                ))}
              </Stack>
            ) : view === 'coverage' ? (
              <Stack gapPx={6}>
                {coverage(resolved).map(({ contract, source, missing }) => (
                  <Row key={contract} justify="between">
                    <Text size={12} mono>
                      {contract}
                    </Text>
                    <HausBadge
                      label={
                        missing.length > 0
                          ? `${SOURCE_LABEL[source]} · ${missing.length} gaps`
                          : SOURCE_LABEL[source]
                      }
                      tone={source === 'own' ? 'success' : source === 'base' ? 'warning' : 'danger'}
                    />
                  </Row>
                ))}
              </Stack>
            ) : (
              <Box style={chrome.code} ariaLabel="Resolved tokens" tabIndex={0}>
                <Text size={11} mono style={{ typography: { whiteSpace: 'pre-wrap' } }}>
                  {JSON.stringify(resolved.tokens, null, 2)}
                </Text>
              </Box>
            )}
            <Button variant="plain" onClick={download}>
              Download inspection JSON
            </Button>
          </Stack>
        </SidebarContent>
      </Sidebar>
    </HausUiProvider>
  );
}
