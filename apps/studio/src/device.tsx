/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** The window that a component is shown in: any device, and a part of it, inside of Studio. */

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { colorToken, corners, insets, pct, px, type UiStyleSpec } from '@kgx/ir';
import {
  AdaptiveContainer,
  AdaptiveScope,
  Box,
  Checkbox,
  KgxSelect,
  KgxSlider,
  Row,
  Stack,
  Text,
  type AdaptiveFacts,
} from '@kgx/ui';

const touch = { available: ['touch', 'keyboard'], active: 'touch', hover: false } as const;
const remote = { available: ['remote'], active: 'remote', hover: false } as const;
const crown = { available: ['touch', 'rotary'], active: 'touch', hover: false } as const;
const edges = (top = 0, right = 0, bottom = 0, left = 0) => ({ top, right, bottom, left });

interface Device {
  readonly label: string;
  /** Without them the component has the room that Studio has. */
  readonly facts?: AdaptiveFacts & {
    readonly window: { readonly width: number; readonly height: number };
  };
  /** How high the keyboard of this device is, where it has one on the screen. */
  readonly keyboard?: number;
}

const phone = { device: 'phone', input: touch } as const;
const tablet = { device: 'tablet', input: touch } as const;

export const DEVICES = {
  studio: { label: 'Studio' },
  small: {
    label: 'Small phone',
    facts: { ...phone, window: { width: 320, height: 568 }, safeArea: edges(20) },
    keyboard: 253,
  },
  phone: {
    label: 'Phone',
    facts: { ...phone, window: { width: 390, height: 844 }, safeArea: edges(59, 0, 34) },
    keyboard: 336,
  },
  landscape: {
    label: 'Phone on its side',
    facts: { ...phone, window: { width: 844, height: 390 }, safeArea: edges(0, 59, 21, 59) },
    keyboard: 209,
  },
  fold: {
    label: 'Foldable, open',
    facts: {
      ...tablet,
      window: { width: 673, height: 841 },
      safeArea: edges(40, 0, 24),
      fold: { x: 324, y: 0, width: 25, height: 841, occluding: false },
    },
    keyboard: 300,
  },
  split: {
    label: 'Tablet, half of the screen',
    facts: { ...tablet, window: { width: 507, height: 834 }, safeArea: edges(24, 0, 20) },
    keyboard: 398,
  },
  tablet: {
    label: 'Tablet',
    facts: { ...tablet, window: { width: 834, height: 1194 }, safeArea: edges(24, 0, 20) },
    keyboard: 398,
  },
  tv: {
    label: 'TV',
    facts: {
      device: 'tv',
      input: remote,
      window: { width: 960, height: 540 },
      safeArea: edges(27, 48, 27, 48),
    },
  },
  watch: {
    label: 'Watch',
    facts: {
      device: 'watch',
      input: crown,
      window: { width: 198, height: 242 },
      safeArea: edges(32, 0, 20),
    },
  },
  round: {
    label: 'Round watch',
    facts: {
      device: 'watch',
      shape: 'round',
      input: crown,
      window: { width: 227, height: 227 },
      safeArea: edges(24, 24, 24, 24),
    },
  },
} as const satisfies Readonly<Record<string, Device>>;

export type DeviceId = keyof typeof DEVICES;
const ids = Object.keys(DEVICES) as DeviceId[];
const options = ids.map((value) => ({ value, label: DEVICES[value].label }));

export interface PreviewWindow {
  readonly device: DeviceId;
  /** The part of the window's width that the component has, in percent. */
  readonly part: number;
  readonly keyboard: boolean;
  readonly rtl: boolean;
}

const WHOLE: PreviewWindow = { device: 'studio', part: 100, keyboard: false, rtl: false };
const PreviewWindowContext = createContext<{
  readonly value: PreviewWindow;
  readonly change: (patch: Partial<PreviewWindow>) => void;
}>({ value: WHOLE, change: () => undefined });

export function PreviewWindowProvider({ children }: { readonly children: ReactNode }) {
  const [value, setValue] = useState(WHOLE);
  const context = useMemo(
    () => ({
      value,
      change: (patch: Partial<PreviewWindow>) => setValue((now) => ({ ...now, ...patch })),
    }),
    [value],
  );
  return <PreviewWindowContext.Provider value={context}>{children}</PreviewWindowContext.Provider>;
}

/** The facts of a device with the choices of the person on top. */
export function previewFacts({ device, keyboard, rtl }: PreviewWindow): AdaptiveFacts {
  const { facts, keyboard: height = 0 }: Device = DEVICES[device];
  return {
    safeArea: edges(),
    fold: undefined,
    shape: 'rect',
    ...facts,
    keyboard: keyboard ? height : 0,
    direction: rtl ? 'rtl' : 'ltr',
  };
}

export function PreviewWindowControls() {
  const { value, change } = useContext(PreviewWindowContext);
  const { keyboard }: Device = DEVICES[value.device];
  return (
    <Stack gapPx={10} align="stretch">
      <Text size={12} weight={600} tone="muted">
        Preview
      </Text>
      <Row align="center" justify="between" gapPx={6}>
        <Text size={11.5} weight={600} tone="muted">
          Device
        </Text>
        <Box style={{ layout: { width: px(164) } }}>
          <KgxSelect<DeviceId>
            aria-label="Device of the preview"
            value={value.device}
            options={options}
            onChange={(device) => change({ device })}
          />
        </Box>
      </Row>
      <Row align="center" justify="between" gapPx={6}>
        <Text size={11.5} weight={600} tone="muted">
          Room
        </Text>
        <Box style={{ layout: { width: px(110) } }}>
          <KgxSlider
            aria-label="Part of the window that the component has"
            min={20}
            max={100}
            step={5}
            value={value.part}
            onChange={(part) => change({ part })}
          />
        </Box>
        <Text mono size={11.5} tone="muted">{`${value.part}%`}</Text>
      </Row>
      <Checkbox
        label="Keyboard on the screen"
        checked={value.keyboard && keyboard !== undefined}
        disabled={keyboard === undefined}
        onChange={(shown) => change({ keyboard: shown })}
      />
      <Checkbox label="Right to left" checked={value.rtl} onChange={(rtl) => change({ rtl })} />
    </Stack>
  );
}

/** Shows a component as a window of the chosen device would have it. */
export function PreviewWindowFrame({ children }: { readonly children: ReactNode }) {
  const { value } = useContext(PreviewWindowContext);
  const facts = useMemo(() => previewFacts(value), [value]);
  const { facts: device }: Device = DEVICES[value.device];
  const { safeArea, keyboard = 0 } = facts;
  const style: UiStyleSpec = device
    ? {
        layout: {
          position: 'relative',
          width: px(device.window.width),
          height: px(device.window.height),
          maxWidth: pct(100),
          overflowX: 'auto',
          overflowY: 'auto',
          padding: insets(
            safeArea?.top ?? 0,
            safeArea?.right ?? 0,
            Math.max(safeArea?.bottom ?? 0, keyboard),
            safeArea?.left ?? 0,
          ),
        },
        corners: corners(facts.shape === 'round' ? 999 : 28, 'round'),
        border: { width: 1, style: 'solid', color: colorToken('border') },
      }
    : { layout: { width: pct(100) } };
  // The same tree for every device, so that a component keeps its state when the window changes.
  return (
    <Box
      style={{
        ...style,
        layout: { ...style.layout, writingDirection: value.rtl ? 'rtl' : 'ltr' },
      }}
    >
      <AdaptiveScope facts={facts}>
        <AdaptiveContainer style={{ layout: { width: pct(value.part) } }}>
          {children}
        </AdaptiveContainer>
      </AdaptiveScope>
    </Box>
  );
}
