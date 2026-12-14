/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import type { ControlSize } from '../../tokens/controls.js';
import { Box, Pressable, Row, Stack } from '../elements.js';
import { useControllable } from '../kit/controllable.js';
import { KgxSwitch, type SwitchProps as KitSwitchProps } from '../kit/switch.js';

export interface SwitchGroupProps {
  readonly id?: string;
  readonly orientation?: 'vertical' | 'horizontal';
  readonly isDisabled?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

const SwitchGroupDisabledContext = React.createContext(false);

export function SwitchGroup({
  id,
  orientation = 'vertical',
  isDisabled = false,
  'aria-label': ariaLabel,
  className,
  style,
  children,
}: SwitchGroupProps): React.ReactElement {
  return (
    <SwitchGroupDisabledContext.Provider value={isDisabled}>
      <Box
        id={id}
        role="group"
        ariaLabel={ariaLabel}
        className={className}
        dataKind="switch-group"
        style={composeStyles(
          {
            layout: {
              display: 'flex',
              direction: orientation === 'horizontal' ? 'row' : 'column',
              gap: px(orientation === 'horizontal' ? 16 : 10),
              ...(orientation === 'horizontal' ? { wrap: 'wrap' } : {}),
            },
          },
          style,
        )}
      >
        {children}
      </Box>
    </SwitchGroupDisabledContext.Provider>
  );
}

interface SwitchItemCtx {
  readonly isSelected: boolean;
  readonly isDisabled: boolean;
  readonly size: ControlSize;
}

const SwitchItemContext = React.createContext<SwitchItemCtx | null>(null);

export interface CompoundSwitchProps extends KitSwitchProps {
  readonly defaultSelected?: boolean;
  readonly isReadOnly?: boolean;
  readonly isInvalid?: boolean;
  readonly name?: string;
  readonly value?: string;
  readonly onPress?: () => void;
  readonly children?: React.ReactNode | ((state: SwitchItemCtx) => React.ReactNode);
}

function SwitchRoot(props: CompoundSwitchProps): React.ReactElement {
  const groupDisabled = React.useContext(SwitchGroupDisabledContext);
  const {
    id,
    checked,
    isSelected,
    defaultChecked,
    defaultSelected,
    disabled,
    isDisabled,
    isReadOnly = false,
    size = 'md',
    'aria-label': ariaLabel,
    className,
    style,
    onChange,
    onCheckedChange,
    onPress,
    children,
    ...rest
  } = props;

  const effDisabled = Boolean(isDisabled ?? disabled ?? groupDisabled);
  const emit = React.useCallback(
    (next: boolean) => {
      onChange?.(next);
      onCheckedChange?.(next);
    },
    [onChange, onCheckedChange],
  );
  const [selected, setSelected] = useControllable(
    checked ?? isSelected,
    defaultChecked ?? defaultSelected ?? false,
    emit,
  );

  if (children === undefined) {
    return (
      <KgxSwitch
        {...rest}
        id={id}
        checked={checked}
        isSelected={isSelected}
        defaultChecked={defaultChecked ?? defaultSelected}
        disabled={effDisabled}
        size={size}
        aria-label={ariaLabel}
        className={className}
        style={style}
        onChange={isReadOnly ? undefined : emit}
      />
    );
  }

  const itemCtx: SwitchItemCtx = { isSelected: selected, isDisabled: effDisabled, size };
  return (
    <SwitchItemContext.Provider value={itemCtx}>
      <Pressable
        id={id}
        role="switch"
        ariaChecked={selected}
        ariaLabel={ariaLabel}
        disabled={effDisabled}
        className={className}
        dataKind="switch"
        onActivate={() => {
          if (effDisabled || isReadOnly) return;
          setSelected(!selected);
          onPress?.();
        }}
        style={composeStyles(
          {
            layout: {
              display: 'inline-flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(10),
            },
            material: new SolidMaterial(transparentColor),
            border: { width: 0, style: 'none', color: transparentColor },
            opacity: effDisabled ? 0.45 : 1,
            cursor: effDisabled ? 'default' : 'pointer',
            selectNone: true,
          },
          style,
        )}
      >
        {typeof children === 'function' ? children(itemCtx) : children}
      </Pressable>
    </SwitchItemContext.Provider>
  );
}

export function SwitchControl({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(SwitchItemContext);
  const on = Boolean(ctx?.isSelected);
  const w = ctx?.size === 'lg' ? 46 : ctx?.size === 'sm' ? 32 : 40;
  const h = ctx?.size === 'lg' ? 26 : ctx?.size === 'sm' ? 18 : 22;
  return (
    <Row
      ariaHidden
      align="center"
      justify={on ? 'end' : 'start'}
      className={className}
      dataKind="switch-control"
      style={composeStyles(
        {
          layout: { width: px(w), height: px(h), padding: insets(2), flexShrink: 0 },
          material: new SolidMaterial(on ? colorToken('switchOn') : colorToken('switchTrack')),
          corners: corners(999, 'round'),
          transitionMs: 150,
        },
        style,
      )}
    >
      {children ?? <SwitchThumb />}
    </Row>
  );
}

export function SwitchThumb({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(SwitchItemContext);
  const dim = ctx?.size === 'lg' ? 22 : ctx?.size === 'sm' ? 14 : 18;
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="switch-thumb"
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(dim),
            height: px(dim),
          },
          material: new SolidMaterial(colorToken('card')),
          corners: corners(999, 'round'),
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export function SwitchIcon({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box ariaHidden className={className} dataKind="switch-icon" style={style}>
      {children}
    </Box>
  );
}

export function SwitchContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack gapPx={2} className={className} dataKind="switch-content" style={style}>
      {children}
    </Stack>
  );
}

export const Switch = Object.assign(SwitchRoot, {
  Control: SwitchControl,
  Thumb: SwitchThumb,
  Icon: SwitchIcon,
  Content: SwitchContent,
});
