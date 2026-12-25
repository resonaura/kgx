/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import type { PersistentBarGlassConfig } from '@kgx/ir';
import type { UiStyleSpec } from '@kgx/ir';
import type { ControlSize } from '../../tokens/controls.js';
import { SegmentsEngine } from './segments.js';

export interface SegmentedControlItem<T extends string = string> {
  readonly value: T;
  readonly label: React.ReactNode;
  readonly testId?: string;
  readonly disabled?: boolean;
  /** This one stays, though the others can be deleted. */
  readonly deleteDisabled?: boolean;
}

export interface SegmentedControlProps<T extends string = string> {
  readonly id?: string;
  readonly items?: readonly SegmentedControlItem<T>[];
  readonly options?: readonly SegmentedControlItem<T>[];
  readonly value?: T | null;
  readonly defaultValue?: T | null;
  readonly size?: ControlSize;
  /** As wide as what holds it, in places of one width; past a point they scroll. */
  readonly even?: boolean;
  /** `tabs` when each choice shows another page: it is told so to a screen reader. */
  readonly purpose?: 'choice' | 'tabs';
  /**
   * Lets choices be taken out: by a button that comes with the pointer, and by the Delete key. The
   * last one always stays.
   */
  readonly onDelete?: (value: T) => void;
  /** What the button that deletes is called. */
  readonly deleteLabel?: string;
  /** Enables a theme- and blur-aware frosted glass backdrop beneath segmented controls. */
  readonly backdropBlur?: boolean;
  /** Optional Liquid Glass / blur settings override (defaults to `KgxUiProvider.liquidGlass`). */
  readonly liquidGlass?: PersistentBarGlassConfig;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onChange?: (value: T) => void;
  readonly onValueChange?: (value: T) => void;
}

export function SegmentedControl<T extends string = string>({
  items,
  options,
  onChange,
  onValueChange,
  ...rest
}: SegmentedControlProps<T>): React.ReactElement {
  const resolvedItems = items ?? options ?? [];
  const handleSelect = React.useCallback(
    (val: T) => {
      onChange?.(val);
      onValueChange?.(val);
    },
    [onChange, onValueChange],
  );
  return (
    <SegmentsEngine<T>
      {...rest}
      kind="segmented"
      items={resolvedItems}
      onValueChange={handleSelect}
    />
  );
}
