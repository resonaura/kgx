/* SPDX-License-Identifier: Apache-2.0. */
import {
  AreaChart,
  AreaMark,
  BarChart,
  BarMark,
  Chart,
  ChartTooltip,
  ComposedChart,
  KPI,
  KPIGroup,
  LineChart,
  LineMark,
  PieChart,
  RadarChart,
  RadialChart,
  RuleMark,
  SectorMark,
  Widget,
} from '@kgx/charts';
import {
  AudioPlayer,
  Button,
  MicSelector,
  Row,
  SpeechInput,
  VoiceVisualizer,
  Waveform,
  getAudioPeaks,
} from '@kgx/ui';
import type { Category } from '../types.js';

const TELEMETRY = [
  { label: 'Mon', cpu: 28, mem: 54 },
  { label: 'Tue', cpu: 41, mem: 58 },
  { label: 'Wed', cpu: 36, mem: 62 },
  { label: 'Thu', cpu: 52, mem: 64 },
  { label: 'Fri', cpu: 47, mem: 61 },
];

export const voiceCategory: Category = {
  id: 'voice-audio',
  title: 'Voice & Audio',
  specimens: [
    {
      name: 'AudioPlayer',
      description:
        'Full transport bar with Lucide play/pause/mute controls, speed cycle, and scrubbable waveform.',
      wide: true,
      render: () => (
        <AudioPlayer
          title="Weekly Engineering Briefing"
          artist="KazumiGX Studio"
          durationSec={48}
          peaks={getAudioPeaks([], 36)}
        />
      ),
    },
    {
      name: 'MicSelector',
      description: 'Microphone hardware selector combined with quick mute toggle.',
      render: () => <MicSelector />,
    },
    {
      name: 'SpeechInput',
      description:
        'Voice-to-text composer uniting live waveform visualizer, recording timer, and textarea.',
      wide: true,
      render: () => <SpeechInput defaultValue="Update all themes for contrast compliance." />,
    },
    {
      name: 'VoiceVisualizer',
      description: 'Live animated level bars reacting to active and paused microphone streams.',
      render: () => (
        <Row gapPx={24} wrap>
          <VoiceVisualizer isActive label="Listening" />
          <VoiceVisualizer isActive={false} label="Standby" />
        </Row>
      ),
    },
    {
      name: 'Waveform',
      description: 'Interactive seekable audio bar timeline computed cleanly via `getAudioPeaks`.',
      wide: true,
      render: () => <Waveform peaks={getAudioPeaks([], 42)} progress={0.48} height={44} />,
    },
  ],
};

export const chartsProCategory: Category = {
  id: 'charts-pro',
  title: 'Charts, KPI & Widgets',
  specimens: [
    {
      name: 'KPI',
      description:
        'Metric summary card uniting formatted NumberValue, TrendChip, ProgressBar, and sparkline chart.',
      render: () => (
        <KPI
          title="Monthly Throughput"
          value={14820}
          unit="req/s"
          change={12.4}
          sparkline={[18, 22, 20, 29, 34, 41]}
          subtitle="Rolling 7-day average"
        />
      ),
    },
    {
      name: 'KPIGroup',
      description: 'Responsive multi-metric summary row aligning multiple KPI cards cleanly.',
      wide: true,
      render: () => (
        <KPIGroup>
          <KPI title="Active Nodes" value={42} change={5.2} sparkline={[30, 34, 38, 42]} />
          <KPI
            title="P95 Latency"
            value="14 ms"
            change={-6.1}
            trend="up"
            progress={84}
            progressLabel="SLO budget"
          />
          <KPI
            title="Error Rate"
            value="0.02%"
            change={0}
            trend="neutral"
            subtitle="Zero critical incidents"
          />
        </KPIGroup>
      ),
    },
    {
      name: 'Widget',
      description:
        'Structured telemetry frame supporting title, subtitle, action buttons, loading, and error states.',
      wide: true,
      render: () => (
        <Widget
          title="Cluster Overview"
          subtitle="Live GPU & memory utilization"
          actions={
            <Button size="sm" variant="outline">
              Export
            </Button>
          }
        >
          <AreaChart data={TELEMETRY} index="label" categories={['cpu', 'mem']} height={190} />
        </Widget>
      ),
    },
    {
      name: 'AreaChart',
      description:
        'Smooth area telemetry plot powered directly by `@kgx/charts` scene compilation.',
      wide: true,
      render: () => (
        <AreaChart data={TELEMETRY} index="label" categories={['cpu', 'mem']} height={220} />
      ),
    },
    {
      name: 'BarChart',
      description: 'Categorized vertical or horizontal bar series over `@kgx/charts`.',
      wide: true,
      render: () => (
        <BarChart data={TELEMETRY} index="label" categories={['cpu', 'mem']} height={220} />
      ),
    },
    {
      name: 'LineChart',
      description: 'Multi-series Cartesian trend chart honoring active KGX theme palettes.',
      wide: true,
      render: () => (
        <LineChart data={TELEMETRY} index="label" categories={['cpu', 'mem']} height={220} />
      ),
    },
    {
      name: 'ComposedChart',
      description: 'Mixed bar + line series sharing a single coordinate axis.',
      wide: true,
      render: () => (
        <ComposedChart
          data={TELEMETRY}
          index="label"
          series={[
            { key: 'cpu', name: 'CPU %', type: 'bar' },
            { key: 'mem', name: 'Memory %', type: 'line' },
          ]}
          height={220}
        />
      ),
    },
    {
      name: 'PieChart (Single & Nested Rings)',
      description:
        'Supports both classic single pie/donut cuts and nested concentric rings over `@kgx/charts`.',
      wide: true,
      render: () => (
        <PieChart
          width={280}
          height={260}
          rings={[
            {
              id: 'inner',
              label: 'Compute',
              innerRadiusRatio: 0.25,
              outerRadiusRatio: 0.56,
              items: [
                { id: 'c1', label: 'CPU', value: 65 },
                { id: 'c2', label: 'GPU', value: 35 },
              ],
            },
            {
              id: 'outer',
              label: 'Storage',
              innerRadiusRatio: 0.65,
              outerRadiusRatio: 0.96,
              items: [
                { id: 's1', label: 'NVMe', value: 72 },
                { id: 's2', label: 'Cache', value: 28 },
              ],
            },
          ]}
        />
      ),
    },
    {
      name: 'RadarChart',
      description: 'Multi-axis spider polygon comparing normalized capabilities across rings.',
      render: () => (
        <RadarChart
          width={280}
          height={240}
          data={[
            { axis: 'Speed', score: 88 },
            { axis: 'Theme', score: 95 },
            { axis: 'A11y', score: 90 },
            { axis: 'GPU', score: 84 },
            { axis: 'Parity', score: 92 },
          ]}
          categories={['score']}
        />
      ),
    },
    {
      name: 'RadialChart',
      description: 'Concentric activity/progress gauges over `@kgx/charts`.',
      render: () => (
        <RadialChart
          width={260}
          height={240}
          centerLabel="Health"
          centerValue="92%"
          rings={[
            { id: 'cpu', label: 'CPU', value: 78, max: 100 },
            { id: 'mem', label: 'Memory', value: 92, max: 100 },
          ]}
        />
      ),
    },
    {
      name: 'ChartTooltip',
      description: 'Theme-styled floating hover readout card for series data inspection.',
      render: () => (
        <ChartTooltip
          title="Thursday Telemetry"
          subtitle="5-minute aggregate"
          rows={[
            { label: 'CPU Load', value: '52%', color: '#3b82f6' },
            { label: 'Memory', value: '64%', color: '#10b981' },
          ]}
        />
      ),
    },
    {
      name: 'Chart (Declarative Marks)',
      description:
        'Composable mark-based Chart (BarMark, LineMark, AreaMark, RuleMark, SectorMark) powered by @kgx/charts.',
      wide: true,
      render: () => (
        <Row gapPx={16} wrap>
          <Chart
            data={[
              { month: 'Jan', revenue: 42, target: 38 },
              { month: 'Feb', revenue: 58, target: 44 },
              { month: 'Mar', revenue: 51, target: 50 },
              { month: 'Apr', revenue: 69, target: 56 },
            ]}
            x="month"
            height={200}
            unit="K"
          >
            <AreaMark x="month" y="revenue" label="Revenue" />
            <BarMark x="month" y="target" label="Target" />
            <LineMark x="month" y="revenue" label="Trend" />
            <RuleMark yValue={52} label="Goal" />
          </Chart>
          <Chart
            data={[
              { label: 'Core Engine', share: 48 },
              { label: 'UI Kit', share: 32 },
              { label: 'Charts', share: 20 },
            ]}
            height={200}
          >
            {(item) => (
              <SectorMark
                key={item.label}
                angle={item.share}
                label={item.label}
                innerRadiusRatio={0.55}
              />
            )}
          </Chart>
        </Row>
      ),
    },
  ],
};
