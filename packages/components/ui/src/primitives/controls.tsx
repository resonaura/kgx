/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import type { PersistentBarGlassConfig } from '@kgx/ir';
import type { UiStyleSpec } from '@kgx/ir';
import type { KgxControlSize } from '../styles/controls.js';
import { Box, Stack } from './elements.js';
import { Button, type ButtonProps } from './kit/button.js';
import { SegmentedControl, type SegmentedControlItem } from './kit/segments.js';
import { Slider as KgxSlider } from './form/slider.js';
import type { SliderProps } from './kit/slider.js';
import { KgxSwitch, type SwitchProps } from './kit/switch.js';

export type KgxSwitchProps = SwitchProps;
export type KgxSliderProps = SliderProps;
export { KgxSwitch, KgxSlider };

export interface KgxButtonProps extends ButtonProps {
  readonly label?: string;
  readonly isDisabled?: boolean;
  readonly isPending?: boolean;
  readonly isIconOnly?: boolean;
}

export function KgxButton({
  label,
  disabled,
  isDisabled,
  isPending,
  loading,
  isIconOnly,
  'aria-label': ariaLabel,
  icon,
  children,
  ...props
}: KgxButtonProps): React.ReactElement {
  return (
    <Button
      {...props}
      disabled={disabled ?? isDisabled}
      loading={isPending ?? loading}
      aria-label={ariaLabel ?? label}
      icon={
        isIconOnly
          ? (icon ?? (typeof children === 'function' ? undefined : children) ?? label)
          : icon
      }
    >
      {isIconOnly ? undefined : (children ?? label)}
    </Button>
  );
}

export interface KgxSegmentedOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly disabled?: boolean;
}

export interface KgxSegmentedControlProps<T extends string = string> {
  readonly id?: string;
  readonly value: T;
  readonly options: readonly KgxSegmentedOption<T>[];
  readonly size?: KgxControlSize;
  /** Enables a theme- and blur-aware frosted glass backdrop beneath segmented controls. */
  readonly backdropBlur?: boolean;
  /** Optional Liquid Glass / blur settings override (defaults to `KgxUiProvider.liquidGlass`). */
  readonly liquidGlass?: PersistentBarGlassConfig;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onChange: (value: T) => void;
}

export function KgxSegmentedControl<T extends string = string>({
  id,
  value,
  options,
  size,
  backdropBlur,
  liquidGlass,
  'aria-label': ariaLabel,
  className,
  style,
  onChange,
}: KgxSegmentedControlProps<T>): React.ReactElement {
  return (
    <SegmentedControl<T>
      id={id}
      value={value}
      size={size}
      backdropBlur={backdropBlur}
      liquidGlass={liquidGlass}
      items={options as readonly SegmentedControlItem<T>[]}
      aria-label={ariaLabel}
      className={className}
      style={style}
      onChange={onChange}
    />
  );
}

export interface KgxTabItem {
  readonly key: string;
  readonly label: string;
  readonly icon?: React.ReactNode;
  readonly disabled?: boolean;
  readonly content?: React.ReactNode;
}

export interface KgxTabsProps {
  readonly id?: string;
  readonly items: readonly KgxTabItem[];
  readonly selectedKey?: string;
  readonly defaultSelectedKey?: string;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onSelectionChange?: (key: string) => void;
}

export function KgxTabs({
  id,
  items,
  selectedKey,
  defaultSelectedKey,
  'aria-label': ariaLabel,
  className,
  style,
  onSelectionChange,
}: KgxTabsProps): React.ReactElement {
  const [internalKey, setInternalKey] = React.useState(defaultSelectedKey ?? items[0]?.key ?? '');
  const activeKey = selectedKey ?? internalKey;
  const activeItem = items.find((item) => item.key === activeKey) ?? items[0];

  const select = (key: string) => {
    if (selectedKey === undefined) setInternalKey(key);
    onSelectionChange?.(key);
  };

  return (
    <Stack id={id} className={className} gapPx={12} style={style}>
      <SegmentedControl
        id={id ? `${id}-tabs` : undefined}
        aria-label={ariaLabel}
        value={activeKey}
        items={items.map((item) => ({
          value: item.key,
          label: item.label,
          disabled: item.disabled,
        }))}
        onChange={select}
      />
      {activeItem?.content !== undefined && (
        <Box role="tabpanel" ariaLabel={activeItem.label}>
          {activeItem.content}
        </Box>
      )}
    </Stack>
  );
}
