/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { useRetroLook } from '../../tokens/retro.js';
import { Box, Heading } from '../elements.js';
import { KgxPopover } from '../feedback.js';
import { useControllable } from '../kit/controllable.js';
import { Popover as KitPopover, type PickerPopoverProps } from '../kit/picker/menu.js';

interface PopoverCompoundCtx {
  readonly id: string;
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly placement: 'top' | 'bottom' | 'left' | 'right';
}

const PopoverCompoundContext = React.createContext<PopoverCompoundCtx | null>(null);

export interface CompoundPopoverProps {
  readonly id?: string;
  readonly isOpen?: boolean;
  readonly open?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly placement?: 'top' | 'bottom' | 'left' | 'right';
  readonly offset?: number;
  readonly shouldFlip?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
  // Legacy kit Popover props
  readonly baseId?: string;
  readonly minWidth?: number;
  readonly maxHeight?: number;
  readonly align?: 'start' | 'center' | 'end';
  readonly paddingPx?: number;
  readonly ariaLabel?: string;
  readonly anchorStyle?: UiStyleSpec;
  readonly trigger?: React.ReactNode;
  readonly scrollRef?: React.Ref<unknown>;
  readonly multiple?: boolean;
}

function PopoverRoot(props: CompoundPopoverProps): React.ReactElement {
  const autoId = React.useId();
  if (props.baseId !== undefined && props.trigger !== undefined && props.minWidth !== undefined) {
    const kitProps: Omit<PickerPopoverProps, 'shown' | 'progress' | 'role'> = {
      baseId: props.baseId,
      open: Boolean(props.open ?? props.isOpen),
      minWidth: props.minWidth,
      maxHeight: props.maxHeight,
      align: props.align,
      paddingPx: props.paddingPx,
      ariaLabel: props.ariaLabel,
      anchorStyle: props.anchorStyle,
      trigger: props.trigger,
      scrollRef: props.scrollRef,
      multiple: props.multiple,
      onOpenChange: props.onOpenChange ?? (() => undefined),
      children: props.children,
    };
    return <KitPopover {...kitProps} />;
  }

  const {
    id: explicitId,
    isOpen,
    open: openProp,
    defaultOpen = false,
    onOpenChange,
    placement = 'bottom',
    className,
    style,
    children,
  } = props;
  const id = explicitId ?? autoId;
  const [open, setOpen] = useControllable(isOpen ?? openProp, defaultOpen, onOpenChange);

  const nodes = React.Children.toArray(children);
  const triggerNode = nodes.find(
    (node) => React.isValidElement(node) && node.type === PopoverTrigger,
  );
  const contentNodes = nodes.filter((node) => node !== triggerNode);

  return (
    <PopoverCompoundContext.Provider value={{ id, open, setOpen, placement }}>
      <KgxPopover
        id={id}
        open={open}
        placement={placement}
        className={className}
        style={style}
        onOpenChange={setOpen}
        trigger={triggerNode ?? null}
      >
        {contentNodes}
      </KgxPopover>
    </PopoverCompoundContext.Provider>
  );
}

export function PopoverTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(PopoverCompoundContext);
  return (
    <Box
      className={className}
      dataKind="popover-trigger"
      onPress={() => ctx?.setOpen(!ctx.open)}
      style={composeStyles({ layout: { display: 'inline-flex' } }, style)}
    >
      {children}
    </Box>
  );
}

export function PopoverContent({
  className,
  style,
  children,
}: {
  readonly placement?: 'top' | 'bottom' | 'left' | 'right';
  readonly offset?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const retro = useRetroLook();
  return (
    <Box
      className={className}
      dataKind="popover-content"
      style={composeStyles(
        retro
          ? {
              layout: { padding: insets(retro.kind === 'classic' ? 6 : 10), minWidth: px(180) },
              ...retro.panelSurface,
            }
          : {
              layout: { padding: insets(10), minWidth: px(180) },
              material: new SolidMaterial(colorToken('surfaceElevated')),
              corners: corners(theme.palette.radii.panel),
              border: { width: 1, style: 'solid', color: colorToken('border') },
            },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export function PopoverDialog({
  'aria-label': ariaLabel,
  className,
  style,
  children,
}: {
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      role="dialog"
      ariaLabel={ariaLabel}
      className={className}
      dataKind="popover-dialog"
      style={style}
    >
      {children}
    </Box>
  );
}

export function PopoverHeading({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Heading level={4} size={14} weight={600} className={className} style={style}>
      {children}
    </Heading>
  );
}

export function PopoverArrow({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="popover-arrow"
      style={composeStyles(
        {
          layout: { width: px(8), height: px(8) },
          material: new SolidMaterial(colorToken('surfaceElevated')),
          transform: { rotateDeg: 45 },
          pointerEvents: 'none',
        },
        style,
      )}
    />
  );
}

export const Popover = Object.assign(PopoverRoot, {
  Trigger: PopoverTrigger,
  Content: PopoverContent,
  Dialog: PopoverDialog,
  Heading: PopoverHeading,
  Arrow: PopoverArrow,
});
