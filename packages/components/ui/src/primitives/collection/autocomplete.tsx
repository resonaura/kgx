/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { Box, Pressable, Stack } from '../elements.js';
import { CloseButton } from '../kit/button/close.js';
import {
  ComboBoxContext,
  ComboBoxInput,
  ComboBoxPopover,
  ComboBoxRoot,
  ComboBoxTrigger,
  ComboBoxValue,
  registerComboSlot,
} from './combobox.js';
import { FOCUS_RING } from './ring.js';
import { useFilter, type CollectionKey } from './selection.js';
import { useSay } from '../provider/language.js';

export function AutocompleteTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const cb = React.useContext(ComboBoxContext);
  return (
    <Pressable
      ariaExpanded={cb?.open}
      ariaHasPopup="listbox"
      disabled={cb?.isDisabled}
      className={className}
      dataKind="autocomplete-trigger"
      onActivate={() => cb && !cb.isDisabled && cb.setOpen(!cb.open)}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            gap: px(8),
            minHeight: px(34),
            minWidth: px(200),
            padding: insets(0, 12),
            ...(cb?.fullWidth ? { width: pct(100) } : {}),
          },
          material: new SolidMaterial(colorToken('card')),
          corners: corners(8),
          border: {
            width: 1,
            style: 'solid',
            color: cb?.isInvalid ? colorToken('critical') : colorToken('border'),
          },
          opacity: cb?.isDisabled ? 0.5 : 1,
          cursor: cb?.isDisabled ? 'default' : 'pointer',
          states: { focus: FOCUS_RING },
        },
        style,
      )}
    >
      {children ?? (
        <>
          <ComboBoxValue />
          <ComboBoxTrigger />
        </>
      )}
    </Pressable>
  );
}

export function AutocompleteClearButton({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement | null {
  const t = useSay();
  const cb = React.useContext(ComboBoxContext);
  const hasVal = Boolean(
    cb && (cb.inputValue.length > 0 || (cb.selectedKeys !== 'all' && cb.selectedKeys.size > 0)),
  );
  if (!hasVal || cb?.isDisabled) return null;
  return (
    <CloseButton
      size="sm"
      aria-label={t('Clear')}
      className={className}
      style={style}
      onPress={() => cb?.clear()}
    />
  );
}

export function AutocompletePopover(props: {
  readonly placement?: 'top' | 'bottom' | 'left' | 'right';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return <ComboBoxPopover {...props} />;
}

export function AutocompleteFilter({
  filter,
  placeholder: ownPlaceholder,
  className,
  style,
  children,
}: {
  readonly filter?: (text: string, query: string) => boolean;
  readonly placeholder?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const placeholder = ownPlaceholder ?? t('Filter...');
  const cb = React.useContext(ComboBoxContext);
  const { contains } = useFilter({ sensitivity: 'base' });
  const matcher = filter ?? contains;
  const query = cb?.inputValue ?? '';

  const filterNode = (node: React.ReactNode): React.ReactNode =>
    React.Children.map(node, (child) => {
      if (
        !React.isValidElement<{
          textValue?: string;
          children?: React.ReactNode;
          id?: CollectionKey;
        }>(child)
      )
        return child;
      if (query.trim().length > 0 && child.props.id !== undefined) {
        const text =
          child.props.textValue ??
          (typeof child.props.children === 'string'
            ? child.props.children
            : String(child.props.id));
        if (!matcher(text, query)) return null;
      }
      if (child.props.children !== undefined && typeof child.props.children !== 'string') {
        return React.cloneElement(child, { children: filterNode(child.props.children) });
      }
      return child;
    });

  return (
    <Stack gapPx={6} className={className} dataKind="autocomplete-filter" style={style}>
      <Box
        style={{
          layout: { padding: insets(4, 6) },
          border: {
            width: 0,
            style: 'solid',
            color: transparentColor,
            sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
          },
        }}
      >
        <ComboBoxInput placeholder={placeholder} />
      </Box>
      {filterNode(children)}
    </Stack>
  );
}

registerComboSlot(AutocompleteTrigger, 'trigger');
registerComboSlot(AutocompletePopover, 'popover');

export const Autocomplete = Object.assign(ComboBoxRoot, {
  Trigger: AutocompleteTrigger,
  Value: ComboBoxValue,
  Indicator: ComboBoxTrigger,
  ClearButton: AutocompleteClearButton,
  Popover: AutocompletePopover,
  Filter: AutocompleteFilter,
});
