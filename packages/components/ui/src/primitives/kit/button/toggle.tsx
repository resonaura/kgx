/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  mixColor,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import type { ControlSize } from '../../../tokens/controls.js';
import { Box } from '../../elements.js';
import { Button, type ButtonRenderState } from '../button.js';
import { useControllable } from '../controllable.js';
import { ButtonGroupContext } from './context.js';
import type { ButtonVariant } from './variants.js';

export interface ToggleButtonRenderState extends ButtonRenderState {
  readonly isSelected: boolean;
}

export interface ToggleButtonProps {
  readonly id?: string;
  readonly value?: string;
  readonly variant?: ButtonVariant;
  readonly size?: ControlSize;
  readonly isIconOnly?: boolean;
  readonly fullWidth?: boolean;
  readonly isSelected?: boolean;
  readonly defaultSelected?: boolean;
  readonly isDisabled?: boolean;
  readonly disabled?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onChange?: (isSelected: boolean) => void;
  readonly onPress?: () => void;
  readonly children?: React.ReactNode | ((state: ToggleButtonRenderState) => React.ReactNode);
}

interface ToggleGroupCtx {
  readonly selectionMode: 'single' | 'multiple';
  readonly selectedKeys: ReadonlySet<string>;
  readonly toggle: (key: string) => void;
  readonly size?: ControlSize;
  readonly variant?: ButtonVariant;
  readonly isDisabled: boolean;
  readonly fullWidth: boolean;
  readonly orientation: 'horizontal' | 'vertical';
}

const ToggleButtonGroupContext = React.createContext<ToggleGroupCtx | null>(null);

/** Stateful two-state toggle button that adapts to the active KGX theme. */
export function ToggleButton({
  id,
  value,
  variant,
  size,
  isIconOnly = false,
  fullWidth,
  isSelected: controlledSelected,
  defaultSelected = false,
  isDisabled,
  disabled,
  'aria-label': ariaLabel,
  className,
  style,
  onChange,
  onPress,
  children,
}: ToggleButtonProps): React.ReactElement {
  const group = React.useContext(ToggleButtonGroupContext);
  const key = value ?? id;
  const [localSelected, setLocalSelected] = useControllable(
    controlledSelected,
    defaultSelected,
    onChange,
  );
  const selected = group && key !== undefined ? group.selectedKeys.has(key) : localSelected;
  const effectiveDisabled = isDisabled ?? disabled ?? group?.isDisabled ?? false;
  const effectiveSize = size ?? group?.size;
  const effectiveVariant = variant ?? group?.variant ?? 'secondary';
  const effectiveFullWidth = fullWidth ?? group?.fullWidth ?? false;

  const handlePress = () => {
    if (effectiveDisabled) return;
    if (group && key !== undefined) {
      group.toggle(key);
      onChange?.(!selected);
    } else {
      setLocalSelected(!selected);
    }
    onPress?.();
  };

  const selectedStyle: UiStyleSpec | undefined = selected
    ? {
        material: new SolidMaterial(colorToken('accent')),
        typography: { color: colorToken('accentForeground') },
        border: { width: 1, style: 'solid', color: colorToken('accent') },
        states: {
          hover: {
            material: new SolidMaterial(
              mixColor(colorToken('accent'), colorToken('accentForeground'), 0.1),
            ),
          },
        },
      }
    : undefined;

  return (
    <Button
      id={id}
      variant={selected ? 'primary' : effectiveVariant}
      size={effectiveSize}
      isIconOnly={isIconOnly}
      fullWidth={effectiveFullWidth}
      isDisabled={effectiveDisabled}
      aria-label={ariaLabel}
      aria-pressed={selected}
      className={className}
      style={composeStyles(selectedStyle, style)}
      onPress={handlePress}
    >
      {typeof children === 'function'
        ? (state) => children({ ...state, isSelected: selected })
        : children}
    </Button>
  );
}

export interface ToggleButtonGroupProps {
  readonly id?: string;
  readonly selectionMode?: 'single' | 'multiple';
  readonly selectedKeys?: Iterable<string>;
  readonly defaultSelectedKeys?: Iterable<string>;
  readonly onSelectionChange?: (keys: Set<string>) => void;
  readonly disallowEmptySelection?: boolean;
  readonly orientation?: 'horizontal' | 'vertical';
  readonly size?: ControlSize;
  readonly variant?: ButtonVariant;
  readonly isDetached?: boolean;
  readonly hideSeparator?: boolean;
  readonly fullWidth?: boolean;
  readonly isDisabled?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function toKeySet(keys?: Iterable<string>): Set<string> {
  return keys ? new Set(keys) : new Set();
}

function isToggleElement(node: React.ReactNode): node is React.ReactElement<ToggleButtonProps> {
  return React.isValidElement<ToggleButtonProps>(node) && node.type === ToggleButton;
}

function isToggleSep(node: React.ReactNode): boolean {
  return React.isValidElement(node) && node.type === ToggleButtonGroupSeparator;
}

function ToggleButtonGroupRoot({
  id,
  selectionMode = 'single',
  selectedKeys: controlledKeys,
  defaultSelectedKeys,
  onSelectionChange,
  disallowEmptySelection = false,
  orientation = 'horizontal',
  size,
  variant,
  isDetached = false,
  hideSeparator = false,
  fullWidth = false,
  isDisabled = false,
  'aria-label': ariaLabel,
  className,
  style,
  children,
}: ToggleButtonGroupProps): React.ReactElement {
  const [uncontrolledKeys, setUncontrolledKeys] = React.useState<Set<string>>(() =>
    toKeySet(defaultSelectedKeys),
  );
  const selectedKeys = React.useMemo(
    () => (controlledKeys !== undefined ? toKeySet(controlledKeys) : uncontrolledKeys),
    [controlledKeys, uncontrolledKeys],
  );

  const toggle = React.useCallback(
    (key: string) => {
      const next = new Set(selectedKeys);
      if (selectionMode === 'single') {
        if (next.has(key)) {
          if (disallowEmptySelection) return;
          next.clear();
        } else {
          next.clear();
          next.add(key);
        }
      } else {
        if (next.has(key)) {
          if (disallowEmptySelection && next.size <= 1) return;
          next.delete(key);
        } else {
          next.add(key);
        }
      }
      if (controlledKeys === undefined) setUncontrolledKeys(next);
      onSelectionChange?.(next);
    },
    [controlledKeys, disallowEmptySelection, onSelectionChange, selectedKeys, selectionMode],
  );

  const nodes = React.Children.toArray(children);
  const count = nodes.filter(isToggleElement).length;
  const hasExplicitSep = nodes.some(isToggleSep);
  let index = 0;

  const rendered: React.ReactNode[] = [];
  for (let i = 0; i < nodes.length; i += 1) {
    const child = nodes[i];
    if (!isToggleElement(child)) {
      if (isToggleSep(child) && (hideSeparator || isDetached)) continue;
      rendered.push(child);
      continue;
    }
    const position = index++;
    if (!isDetached && !hideSeparator && !hasExplicitSep && position > 0) {
      rendered.push(
        <ButtonGroupContext.Provider
          key={`tsep-${position}`}
          value={{ orientation, index: position, count, fullWidth }}
        >
          <ToggleButtonGroupSeparator />
        </ButtonGroupContext.Provider>,
      );
    }
    const keyVal = child.props.value ?? child.props.id ?? String(position);
    const wrapped = React.cloneElement(child, {
      id: child.props.id ?? keyVal,
      value: keyVal,
    });
    rendered.push(
      isDetached ? (
        <React.Fragment key={child.key ?? position}>{wrapped}</React.Fragment>
      ) : (
        <ButtonGroupContext.Provider
          key={child.key ?? position}
          value={{ orientation, index: position, count, fullWidth }}
        >
          {wrapped}
        </ButtonGroupContext.Provider>
      ),
    );
  }

  return (
    <ToggleButtonGroupContext.Provider
      value={{
        selectionMode,
        selectedKeys,
        toggle,
        size,
        variant,
        isDisabled,
        fullWidth,
        orientation,
      }}
    >
      <Box
        id={id}
        role="group"
        ariaLabel={ariaLabel}
        className={className}
        dataKind="toggle-button-group"
        style={composeStyles(
          {
            layout: {
              display: 'inline-flex',
              direction: orientation === 'horizontal' ? 'row' : 'column',
              alignItems: 'stretch',
              gap: px(isDetached ? 6 : 0),
              ...(fullWidth ? { width: pct(100) } : {}),
            },
            material: new SolidMaterial(transparentColor),
          },
          style,
        )}
      >
        {rendered}
      </Box>
    </ToggleButtonGroupContext.Provider>
  );
}

export interface ToggleButtonGroupSeparatorProps {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

export function ToggleButtonGroupSeparator({
  className,
  style,
}: ToggleButtonGroupSeparatorProps): React.ReactElement {
  const group = React.useContext(ButtonGroupContext);
  const vertical = typeof group === 'object' && group.orientation === 'vertical';
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="toggle-button-group-separator"
      style={composeStyles(
        {
          layout: {
            alignSelf: 'stretch',
            flexShrink: 0,
            width: vertical ? pct(100) : px(1),
            height: vertical ? px(1) : undefined,
          },
          material: new SolidMaterial(colorToken('separator')),
          pointerEvents: 'none',
          opacity: 0.7,
        },
        style,
      )}
    />
  );
}

export const ToggleButtonGroup = Object.assign(ToggleButtonGroupRoot, {
  Separator: ToggleButtonGroupSeparator,
});
