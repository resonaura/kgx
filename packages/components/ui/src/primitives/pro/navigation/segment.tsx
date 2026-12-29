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
import { segmentedContract } from '@kgx/contracts';
import { useSkin } from '../../../design/skin.js';
import { composeStyles } from '../../../styles/sheet.js';
import type { ControlSize } from '../../../tokens/controls.js';
import { useKgxUi } from '../../context.js';
import { Pressable, Row, Text } from '../../elements.js';
import { Separator } from '../../layout/separator.js';
import { useControllable } from '../../kit/controllable.js';
import { SegmentedControl, type SegmentChoiceItem } from '../../kit/segments.js';
import { useSay } from '../../provider/language.js';

interface SegmentCtx {
  readonly selectedKey: string;
  readonly select: (key: string) => void;
  readonly variant: 'default' | 'ghost';
  readonly size: ControlSize;
  readonly isDisabled: boolean;
}

const SegmentContext = React.createContext<SegmentCtx | null>(null);

export interface SegmentProps {
  readonly id?: string;
  readonly variant?: 'default' | 'ghost';
  readonly size?: ControlSize;
  readonly selectedKey?: string;
  readonly defaultSelectedKey?: string;
  readonly onSelectionChange?: (key: string) => void;
  readonly isDisabled?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function SegmentRoot({
  id,
  variant = 'default',
  size = 'md',
  selectedKey: controlledKey,
  defaultSelectedKey = '',
  onSelectionChange,
  isDisabled = false,
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: SegmentProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Segment control');
  const { theme } = useKgxUi();
  const skin = useSkin(segmentedContract.name);
  const [selectedKey, setSelectedKey] = useControllable(
    controlledKey,
    defaultSelectedKey,
    onSelectionChange,
  );
  const items = React.useMemo<SegmentChoiceItem<string>[]>(() => {
    const out: SegmentChoiceItem<string>[] = [];
    let onlyItems = true;
    React.Children.forEach(children, (child) => {
      if (
        !React.isValidElement<{
          readonly id?: string;
          readonly isDisabled?: boolean;
          readonly children?: React.ReactNode;
        }>(child)
      ) {
        if (child !== null && child !== undefined && typeof child !== 'boolean') onlyItems = false;
        return;
      }
      if (child.type === SegmentItem && child.props.id !== undefined) {
        out.push({
          value: child.props.id,
          label: child.props.children,
          disabled: Boolean(isDisabled || child.props.isDisabled),
        });
      } else {
        onlyItems = false;
      }
    });
    return onlyItems && out.length > 0 ? out : [];
  }, [children, isDisabled]);

  if (variant !== 'ghost' && items.length > 0) {
    return (
      <SegmentedControl<string>
        id={id}
        aria-label={ariaLabel}
        size={size}
        value={selectedKey || (items[0]?.value ?? null)}
        onValueChange={(next) => {
          if (!isDisabled) setSelectedKey(next);
        }}
        items={items}
        className={className}
        style={style}
      />
    );
  }

  return (
    <SegmentContext.Provider
      value={{
        selectedKey,
        select: (k) => {
          if (!isDisabled) setSelectedKey(k);
        },
        variant,
        size,
        isDisabled,
      }}
    >
      <Row
        id={id}
        role="radiogroup"
        ariaLabel={ariaLabel}
        gapPx={4}
        align="center"
        className={className}
        dataKind="segment"
        style={composeStyles(
          variant === 'ghost'
            ? {
                layout: { display: 'inline-flex', padding: insets(2) },
                material: new SolidMaterial(transparentColor),
              }
            : skin.style(
                'track',
                {
                  layout: { display: 'inline-flex', padding: insets(4) },
                  material: new SolidMaterial(colorToken('segmentTrack')),
                  corners: corners(theme.palette.radii.control),
                },
                ['trough'],
              ),
          style,
        )}
      >
        {children}
      </Row>
    </SegmentContext.Provider>
  );
}

export function SegmentItem({
  id,
  isDisabled = false,
  className,
  style,
  children,
}: {
  readonly id: string;
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const ctx = React.useContext(SegmentContext);
  const skin = useSkin(segmentedContract.name);
  const selected = ctx?.selectedKey === id;
  const disabled = Boolean(isDisabled || ctx?.isDisabled);
  const padY = ctx?.size === 'lg' ? 7 : ctx?.size === 'sm' ? 4 : 5;
  const padX = ctx?.size === 'lg' ? 14 : ctx?.size === 'sm' ? 9 : 11;

  return (
    <Pressable
      role="radio"
      ariaChecked={selected}
      disabled={disabled}
      className={className}
      dataKind="segment-item"
      dataAttrs={{ selected: selected ? 'true' : undefined }}
      onActivate={() => {
        if (!disabled) ctx?.select(id);
      }}
      style={composeStyles(
        skin.style(
          selected ? 'indicator' : 'segment',
          {
            layout: {
              display: 'inline-flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(6),
              padding: insets(padY, padX),
            },
            material: new SolidMaterial(selected ? colorToken('segmentThumb') : transparentColor),
            corners: corners(Math.max(4, theme.palette.radii.control - 2)),
            border: { width: 0, style: 'none', color: transparentColor },
            opacity: disabled ? 0.4 : 1,
            cursor: disabled ? 'default' : 'pointer',
          },
          selected ? ['knob'] : [],
        ),
        style,
      )}
    >
      {typeof children === 'string' || typeof children === 'number' ? (
        <Text size={13} weight={selected ? 600 : 500} tone={selected ? 'primary' : 'secondary'}>
          {children}
        </Text>
      ) : (
        children
      )}
    </Pressable>
  );
}

export function SegmentSeparator({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <Separator
      isDecorative
      orientation="vertical"
      className={className}
      style={composeStyles({ layout: { height: px(16) } }, style)}
    />
  );
}

export const Segment = Object.assign(SegmentRoot, {
  Item: SegmentItem,
  Separator: SegmentSeparator,
});
