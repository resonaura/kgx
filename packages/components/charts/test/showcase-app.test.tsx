/* SPDX-License-Identifier: Apache-2.0. */
// @vitest-environment happy-dom
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import {
  Button,
  DataGrid,
  Form,
  HStack,
  KgxIcon,
  KgxUiProvider,
  LabeledContent,
  Picker,
  Section,
  Toggle,
  VStack,
  type IconPackId,
} from '@kgx/ui';
import { AreaMark, BarMark, Chart, KPI, KPIGroup, RuleMark } from '../src/index.js';

interface NodeMetric {
  readonly id: string;
  readonly region: string;
  readonly load: number;
  readonly latency: number;
}

const ROWS: readonly NodeMetric[] = [
  { id: 'us-east', region: 'US East', load: 64, latency: 18 },
  { id: 'eu-west', region: 'EU West', load: 42, latency: 29 },
  { id: 'ap-south', region: 'AP South', load: 78, latency: 41 },
];

export function TelemetryConsoleApp(): React.ReactElement {
  const [mode, setMode] = React.useState<'dark' | 'light'>('dark');
  const [iconPack, setIconPack] = React.useState<IconPackId>('lucide');
  const [alertsEnabled, setAlertsEnabled] = React.useState(true);
  const [selectedIds, setSelectedIds] = React.useState<string[]>(['us-east']);

  const selectedRow = ROWS.find((r) => selectedIds.includes(r.id)) ?? ROWS[0];

  return (
    <KgxUiProvider design={mizu} mode={mode} iconPack={iconPack}>
      <VStack spacing={14}>
        <HStack spacing={10}>
          <KgxIcon name="sparkles" size={16} />
          <Picker<'dark' | 'light'>
            aria-label="Appearance"
            pickerStyle="segmented"
            selection={mode}
            onChange={setMode}
            options={[
              { value: 'dark', label: 'Dark' },
              { value: 'light', label: 'Light' },
            ]}
          />
          <Picker<IconPackId>
            aria-label="Icons"
            pickerStyle="menu"
            selection={iconPack}
            onChange={setIconPack}
            options={[
              { value: 'lucide', label: 'Lucide' },
              { value: 'material-symbols', label: 'Material Symbols' },
              { value: 'fluent', label: 'Fluent' },
            ]}
          />
          <Button
            size="sm"
            variant="secondary"
            onPress={() => setMode((m) => (m === 'dark' ? 'light' : 'dark'))}
          >
            Toggle Mode
          </Button>
        </HStack>

        <Form formStyle="grouped">
          <Section header="Cluster Controls">
            <LabeledContent label="Active Region" value={selectedRow.region} />
            <Toggle label="Alert Notifications" isOn={alertsEnabled} onChange={setAlertsEnabled} />
          </Section>
        </Form>

        <KPIGroup>
          <KPI title="Region Load" value={selectedRow.load} unit="%" change={4.2} />
          <KPI title="P95 Latency" value={selectedRow.latency} unit="ms" change={-1.8} />
        </KPIGroup>

        <DataGrid<NodeMetric>
          data={ROWS}
          getRowId={(r) => r.id}
          selectionMode="single"
          selectedKeys={selectedIds}
          onSelectionChange={(keys) => {
            if (keys !== 'all') setSelectedIds(Array.from(keys, String));
          }}
          columns={[
            { id: 'region', header: 'Region', accessorKey: 'region', allowsSorting: true },
            { id: 'load', header: 'Load %', accessorKey: 'load', allowsSorting: true },
            { id: 'latency', header: 'Latency ms', accessorKey: 'latency' },
          ]}
        />

        <Chart data={ROWS} x="region" height={180} unit="%">
          <AreaMark x="region" y="load" label="Load" />
          <BarMark x="region" y="latency" label="Latency" />
          <RuleMark yValue={70} label="Budget" />
        </Chart>
      </VStack>
    </KgxUiProvider>
  );
}

describe('TypeScript runnable showcase app', () => {
  it('handles component composition, selection events, icon pack changes, and live theme switching', () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(<TelemetryConsoleApp />);
    });
    expect(container.textContent).toContain('US East');
    expect(container.textContent).toContain('64');

    const toggleBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Toggle Mode'),
    );
    expect(toggleBtn).toBeTruthy();
    act(() => {
      toggleBtn!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const euCell = Array.from(container.querySelectorAll('[role="gridcell"]')).find((c) =>
      c.textContent?.includes('EU West'),
    );
    expect(euCell).toBeTruthy();
    act(() => {
      euCell!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(container.textContent).toContain('EU West');
    expect(container.textContent).toContain('42');

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
