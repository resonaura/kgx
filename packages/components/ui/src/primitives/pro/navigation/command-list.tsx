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
import { composeStyles } from '../../../styles/sheet.js';
import { useRetroLook } from '../../../tokens/retro.js';
import { Box, Pressable, Row, ScrollView, Stack, Text } from '../../elements.js';
import { Separator } from '../../layout/separator.js';
import type { BackdropVariant } from '../../overlay/drawer.js';
import { useSay } from '../../provider/language.js';

export interface CommandCtx {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly inputValue: string;
  readonly setInputValue: (val: string) => void;
  readonly filter: (text: string, query: string, keywords?: readonly string[]) => boolean;
  readonly isDismissable: boolean;
  readonly variant: BackdropVariant;
  readonly size: 'sm' | 'md' | 'lg';
  readonly activeId: string | null;
  readonly setActiveId: (id: string | null) => void;
  readonly registerItem: (id: string, onSelect?: () => void) => () => void;
  readonly moveActive: (dir: 1 | -1) => void;
  readonly triggerActive: () => void;
}

export const CommandContext = React.createContext<CommandCtx | null>(null);

export function CommandList({
  renderEmptyState,
  className,
  style,
  children,
}: {
  readonly renderEmptyState?: () => React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const cmd = React.useContext(CommandContext);
  const hasVisibleItem = React.useMemo(() => {
    if (!cmd || !cmd.inputValue.trim()) return true;
    let found = false;
    const scan = (node: React.ReactNode) => {
      React.Children.forEach(node, (child) => {
        if (
          !React.isValidElement<{
            textValue?: string;
            keywords?: readonly string[];
            children?: React.ReactNode;
          }>(child)
        )
          return;
        if (child.type === CommandItem) {
          const text =
            child.props.textValue ??
            (typeof child.props.children === 'string' ? child.props.children : '');
          if (cmd.filter(text, cmd.inputValue, child.props.keywords)) found = true;
        } else if (child.props.children !== undefined) {
          scan(child.props.children);
        }
      });
    };
    scan(children);
    return found;
  }, [children, cmd]);

  return (
    <ScrollView
      className={className}
      style={composeStyles({ layout: { maxHeight: px(320), padding: insets(6) } }, style)}
    >
      <Stack role="listbox" gapPx={2}>
        {hasVisibleItem
          ? children
          : (renderEmptyState?.() ?? (
              <Box
                style={{
                  layout: {
                    padding: insets(20),
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                }}
              >
                <Text size={13} tone="muted">
                  {t('No results found.')}
                </Text>
              </Box>
            ))}
      </Stack>
    </ScrollView>
  );
}

export function CommandGroup({
  heading,
  className,
  style,
  children,
}: {
  readonly heading?: React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack
      role="group"
      gapPx={2}
      className={className}
      dataKind="command-group"
      style={composeStyles({ layout: { padding: insets(4, 0) } }, style)}
    >
      {heading != null && (
        <Box style={{ layout: { padding: insets(4, 10) } }}>
          <Text size={11.5} weight={600} tone="muted">
            {heading}
          </Text>
        </Box>
      )}
      {children}
    </Stack>
  );
}

export function CommandItem({
  id: explicitId,
  textValue,
  keywords,
  onAction,
  onSelect,
  isDisabled = false,
  className,
  style,
  children,
}: {
  readonly id?: string;
  readonly textValue?: string;
  readonly keywords?: readonly string[];
  readonly onAction?: () => void;
  readonly onSelect?: () => void;
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const autoId = React.useId();
  const id = explicitId ?? autoId;
  const cmd = React.useContext(CommandContext);
  const retro = useRetroLook();
  const label = textValue ?? (typeof children === 'string' ? children : id);
  const visible = !cmd || cmd.filter(label, cmd.inputValue, keywords);
  const active = cmd?.activeId === id;
  const invoke = React.useCallback(() => {
    if (isDisabled) return;
    onAction?.();
    onSelect?.();
  }, [isDisabled, onAction, onSelect]);

  React.useEffect(() => {
    if (!visible || isDisabled || !cmd) return undefined;
    return cmd.registerItem(id, invoke);
  }, [cmd, id, invoke, isDisabled, visible]);

  if (!visible) return null;
  const activeInk = retro ? retro.selectionInk(active) : colorToken('textPrimary');

  return (
    <Pressable
      id={id}
      role="option"
      ariaSelected={active}
      disabled={isDisabled}
      className={className}
      dataKind="command-item"
      onPointerEnter={() => cmd?.setActiveId(id)}
      onActivate={invoke}
      style={composeStyles(
        retro
          ? {
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                justifyContent: 'between',
                gap: px(8),
                width: pct(100),
                padding: insets(retro.kind === 'classic' ? 4 : 7, 10),
              },
              ...retro.selectionStyle(active),
              typography: { color: activeInk },
              opacity: isDisabled ? 0.45 : 1,
              cursor: isDisabled ? 'default' : 'pointer',
              transitionMs: retro.motion.transitionMs,
            }
          : {
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                justifyContent: 'between',
                gap: px(10),
                width: pct(100),
                padding: insets(8, 10),
              },
              material: new SolidMaterial(
                active ? colorToken('selectionHighlight') : transparentColor,
              ),
              corners: corners(8),
              border: { width: 0, style: 'none', color: transparentColor },
              opacity: isDisabled ? 0.45 : 1,
              cursor: isDisabled ? 'default' : 'pointer',
            },
        style,
      )}
    >
      {typeof children === 'string' || typeof children === 'number' ? (
        <Text
          size={retro?.kind === 'classic' ? 12 : 13.5}
          weight={500}
          style={{ typography: { color: activeInk } }}
        >
          {children}
        </Text>
      ) : (
        children
      )}
    </Pressable>
  );
}

export function CommandSeparator({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <Separator
      isDecorative
      className={className}
      style={composeStyles({ layout: { margin: insets(4, 0) } }, style)}
    />
  );
}

export function CommandFooter({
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
      justify="between"
      gapPx={12}
      className={className}
      dataKind="command-footer"
      style={composeStyles(
        {
          layout: { padding: insets(8, 12) },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          border: {
            width: 0,
            style: 'solid',
            color: transparentColor,
            sides: { top: { width: 1, color: colorToken('borderSubtle') } },
          },
        },
        style,
      )}
    >
      {children}
    </Row>
  );
}
