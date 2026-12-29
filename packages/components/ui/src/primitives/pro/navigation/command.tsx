/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { composeStyles } from '../../../styles/sheet.js';
import { useKgxUi } from '../../context.js';
import { useRetroLook } from '../../../tokens/retro.js';
import { Box, Row, Stack, TextInput } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { CloseButton } from '../../kit/button/close.js';
import { useControllable } from '../../kit/controllable.js';
import { useFilter } from '../../collection/selection.js';
import type { BackdropVariant } from '../../overlay/drawer.js';
import {
  CommandContext,
  CommandFooter,
  CommandGroup,
  CommandItem,
  CommandList,
  CommandSeparator,
} from './command-list.js';
import { useSay } from '../../provider/language.js';

export { CommandFooter, CommandGroup, CommandItem, CommandList, CommandSeparator };

export interface CommandProps {
  readonly id?: string;
  readonly isOpen?: boolean;
  readonly open?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly inputValue?: string;
  readonly defaultInputValue?: string;
  readonly onInputChange?: (value: string) => void;
  readonly filter?: (text: string, query: string, keywords?: readonly string[]) => boolean;
  readonly isDismissable?: boolean;
  readonly variant?: BackdropVariant;
  readonly size?: 'sm' | 'md' | 'lg';
  readonly children?: React.ReactNode;
}

function CommandRoot({
  isOpen,
  open: openProp,
  defaultOpen = true,
  onOpenChange,
  inputValue: controlledInput,
  defaultInputValue = '',
  onInputChange,
  filter: customFilter,
  isDismissable = true,
  variant = 'opaque',
  size = 'md',
  children,
}: CommandProps): React.ReactElement {
  const ctx = useKgxUi();
  const [open, setOpen] = useControllable(isOpen ?? openProp, defaultOpen, onOpenChange);
  const [inputValue, setInputValue] = useControllable(
    controlledInput,
    defaultInputValue,
    onInputChange,
  );
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const { contains } = useFilter({ sensitivity: 'base' });
  const itemsRef = React.useRef<Array<{ id: string; onSelect?: () => void }>>([]);

  const defaultFilter = React.useCallback(
    (text: string, query: string, keywords?: readonly string[]) => {
      if (!query.trim()) return true;
      if (contains(text, query)) return true;
      return Boolean(keywords?.some((kw) => contains(kw, query)));
    },
    [contains],
  );

  const registerItem = React.useCallback(
    (itemId: string, onSelect?: () => void) => {
      const idx = itemsRef.current.findIndex((i) => i.id === itemId);
      if (idx >= 0) itemsRef.current[idx] = { id: itemId, onSelect };
      else itemsRef.current.push({ id: itemId, onSelect });
      if (activeId === null) setActiveId(itemId);
      return () => {
        itemsRef.current = itemsRef.current.filter((i) => i.id !== itemId);
      };
    },
    [activeId],
  );

  const moveActive = React.useCallback(
    (dir: 1 | -1) => {
      const list = itemsRef.current;
      if (list.length === 0) return;
      const pos = list.findIndex((i) => i.id === activeId);
      const next = list[(pos + dir + list.length) % list.length];
      if (next) setActiveId(next.id);
    },
    [activeId],
  );

  const triggerActive = React.useCallback(() => {
    const found = itemsRef.current.find((i) => i.id === activeId);
    found?.onSelect?.();
  }, [activeId]);

  React.useEffect(() => {
    if (!open || !isDismissable) return undefined;
    return ctx.host.subscribeEscape?.(() => setOpen(false));
  }, [ctx.host, isDismissable, open, setOpen]);

  return (
    <CommandContext.Provider
      value={{
        open,
        setOpen,
        inputValue,
        setInputValue,
        filter: customFilter ?? defaultFilter,
        isDismissable,
        variant,
        size,
        activeId,
        setActiveId,
        registerItem,
        moveActive,
        triggerActive,
      }}
    >
      {children}
    </CommandContext.Provider>
  );
}

export function CommandBackdrop({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const ctx = useKgxUi();
  const cmd = React.useContext(CommandContext);
  if (cmd && !cmd.open) return null;
  const scrim = cmd?.variant === 'transparent' ? transparentColor : rgba(0, 0, 0, 0.44);
  const node = (
    <Box
      className={className}
      dataKind="command-backdrop"
      onBackdropPress={() => {
        if (cmd?.isDismissable) cmd.setOpen(false);
      }}
      style={composeStyles(
        {
          layout: {
            position: 'fixed',
            inset: insets(0),
            display: 'flex',
            direction: 'row',
            alignItems: 'start',
            justifyContent: 'center',
            padding: insets(72, 16, 16, 16),
            zIndex: 700,
          },
          material: new SolidMaterial(scrim),
        },
        style,
      )}
    >
      {children}
    </Box>
  );
  return <>{ctx.portal ? ctx.portal(node) : node}</>;
}

const CMD_WIDTH: Readonly<Record<'sm' | 'md' | 'lg', number>> = { sm: 440, md: 560, lg: 680 };

export function CommandContainer({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const retro = useRetroLook();
  const cmd = React.useContext(CommandContext);
  const maxW = CMD_WIDTH[cmd?.size ?? 'md'];
  return (
    <Box
      stopPropagation
      className={className}
      dataKind="command-container"
      style={composeStyles(
        retro
          ? {
              layout: {
                display: 'flex',
                direction: 'column',
                width: px(maxW),
                maxWidth: pct(100),
                overflow: 'hidden',
              },
              ...retro.panelSurface,
            }
          : {
              layout: {
                display: 'flex',
                direction: 'column',
                width: px(maxW),
                maxWidth: pct(100),
                overflow: 'hidden',
              },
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

export function CommandDialog({
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: {
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Command menu');
  return (
    <Stack
      role="dialog"
      ariaModal
      ariaLabel={ariaLabel}
      gapPx={0}
      className={className}
      dataKind="command-dialog"
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      {children}
    </Stack>
  );
}

export function CommandHeader({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const retro = useRetroLook();
  return (
    <Row
      align="center"
      gapPx={8}
      className={className}
      dataKind="command-header"
      style={composeStyles(
        {
          layout: { padding: insets(retro?.kind === 'classic' ? 6 : 10, 12) },
          ...(retro?.kind === 'classic'
            ? {
                material: new SolidMaterial(colorToken('surface')),
                border: {
                  width: 0,
                  style: 'solid',
                  color: colorToken('border'),
                  sides: { bottom: { width: 1, color: colorToken('border') } },
                },
              }
            : retro?.kind === 'metro' || retro?.kind === 'acryl'
              ? {
                  border: {
                    width: 0,
                    style: 'solid',
                    color: colorToken('accent'),
                    sides: { bottom: { width: 2, color: colorToken('accent') } },
                  },
                }
              : {
                  border: {
                    width: 0,
                    style: 'solid',
                    color: transparentColor,
                    sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
                  },
                }),
        },
        style,
      )}
    >
      {children}
    </Row>
  );
}

function CommandInputGroupRoot({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      align="center"
      gapPx={8}
      className={className}
      dataKind="command-input-group"
      style={composeStyles({ layout: { width: pct(100), flexGrow: 1 } }, style)}
    >
      {children}
    </Row>
  );
}

export function CommandInputGroupPrefix({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box ariaHidden style={{ typography: { color: colorToken('textMuted') } }}>
      {children ?? <KgxIcon name="search" size={15} strokeWidth={1.6} />}
    </Box>
  );
}

export function CommandInputGroupInput({
  placeholder: ownPlaceholder,
  autoFocus = true,
}: {
  readonly placeholder?: string;
  readonly autoFocus?: boolean;
}): React.ReactElement {
  const t = useSay();
  const placeholder = ownPlaceholder ?? t('Type a command or search...');
  const cmd = React.useContext(CommandContext);
  const onKeyDown = (ev: HostKeyEvent) => {
    if (!cmd) return;
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      cmd.moveActive(1);
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      cmd.moveActive(-1);
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      cmd.triggerActive();
    } else if (ev.key === 'Escape' && cmd.isDismissable) {
      ev.preventDefault();
      cmd.setOpen(false);
    }
  };
  return (
    <TextInput
      value={cmd?.inputValue ?? ''}
      placeholder={placeholder}
      autoFocus={autoFocus}
      onChange={(next) => cmd?.setInputValue(next)}
      onKeyDown={onKeyDown}
      style={{
        layout: { flexGrow: 1, minWidth: px(0), padding: insets(4, 2) },
        material: new SolidMaterial(transparentColor),
        border: { width: 0, style: 'none', color: transparentColor },
        typography: { size: 14, color: colorToken('textPrimary') },
      }}
    />
  );
}

export function CommandInputGroupSuffix({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return <Box style={{ layout: { flexShrink: 0 } }}>{children}</Box>;
}

export function CommandInputGroupClearButton(): React.ReactElement | null {
  const t = useSay();
  const cmd = React.useContext(CommandContext);
  if (!cmd?.inputValue) return null;
  return (
    <CloseButton size="sm" aria-label={t('Clear search')} onPress={() => cmd.setInputValue('')} />
  );
}

export const CommandInputGroup = Object.assign(CommandInputGroupRoot, {
  Prefix: CommandInputGroupPrefix,
  Input: CommandInputGroupInput,
  Suffix: CommandInputGroupSuffix,
  ClearButton: CommandInputGroupClearButton,
});

export const Command = Object.assign(CommandRoot, {
  Backdrop: CommandBackdrop,
  Container: CommandContainer,
  Dialog: CommandDialog,
  Header: CommandHeader,
  InputGroup: CommandInputGroup,
  List: CommandList,
  Group: CommandGroup,
  Item: CommandItem,
  Separator: CommandSeparator,
  Footer: CommandFooter,
});
