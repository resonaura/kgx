/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  mixColor,
  px,
  SolidMaterial,
  type SemanticColorToken,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { useRetroLook } from '../../tokens/retro.js';
import { Box, Row, Stack, Text } from '../elements.js';
import { Button } from '../kit/button.js';
import { CloseButton } from '../kit/button/close.js';
import { KgxSpinner } from '../spinner.js';
import {
  defaultToastQueue,
  toast,
  ToastQueue,
  type ToastActionProps,
  type ToastAddOptions,
  type ToastItemData,
  type ToastPlacement,
  type ToastPromiseOptions,
  type ToastVariant,
} from './toast-queue.js';
import { useSay } from '../provider/language.js';

export {
  defaultToastQueue,
  toast,
  ToastQueue,
  type ToastActionProps,
  type ToastAddOptions,
  type ToastItemData,
  type ToastPlacement,
  type ToastPromiseOptions,
  type ToastVariant,
};

const TOAST_TONE: Readonly<Record<ToastVariant, SemanticColorToken>> = {
  default: 'textSecondary',
  accent: 'accent',
  success: 'success',
  warning: 'warning',
  danger: 'critical',
};

const ToastItemContext = React.createContext<{
  readonly item: ToastItemData;
  readonly onClose: () => void;
} | null>(null);

export interface ToastProviderProps {
  readonly queue?: ToastQueue;
  readonly placement?: ToastPlacement;
  readonly gap?: number;
  readonly maxVisibleToasts?: number;
  readonly width?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: (item: ToastItemData) => React.ReactNode;
}

export function ToastProvider({
  queue = defaultToastQueue,
  placement = 'bottom end',
  gap = 10,
  maxVisibleToasts = 5,
  width = 360,
  className,
  style,
  children,
}: ToastProviderProps): React.ReactElement | null {
  const t = useSay();
  const ctx = useKgxUi();
  const items = React.useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  const visible = items.slice(-maxVisibleToasts);
  if (visible.length === 0) return null;

  const isTop = placement.startsWith('top');
  const isStart = placement.endsWith('start');
  const isEnd = placement.endsWith('end');

  const region = (
    <Stack
      role="region"
      ariaLabel={t('Notifications')}
      gapPx={gap}
      className={className}
      dataKind="toast-provider"
      onPointerEnter={() => queue.pauseAll()}
      onPointerLeave={() => queue.resumeAll()}
      style={composeStyles(
        {
          layout: {
            position: 'fixed',
            inset: {
              ...(isTop ? { top: px(16) } : { bottom: px(16) }),
              ...(isStart
                ? { left: px(16) }
                : isEnd
                  ? { right: px(16) }
                  : { left: px(16), right: px(16) }),
            },
            width: px(width),
            maxWidth: px(Math.max(240, ctx.viewport.width - 32)),
            alignItems: isStart ? 'start' : isEnd ? 'end' : 'center',
            zIndex: 800,
          },
        },
        style,
      )}
    >
      {visible.map((item) => (
        <ToastItemContext.Provider
          key={item.id}
          value={{ item, onClose: () => queue.close(item.id) }}
        >
          {children ? (
            children(item)
          ) : (
            <ToastRoot toast={item}>
              <ToastIndicator />
              <ToastContent>
                {item.title != null && <ToastTitle>{item.title}</ToastTitle>}
                {item.description != null && (
                  <ToastDescription>{item.description}</ToastDescription>
                )}
              </ToastContent>
              {item.actionProps && (
                <ToastActionButton onPress={item.actionProps.onPress}>
                  {item.actionProps.children}
                </ToastActionButton>
              )}
              <ToastCloseButton />
            </ToastRoot>
          )}
        </ToastItemContext.Provider>
      ))}
    </Stack>
  );

  return <>{ctx.portal ? ctx.portal(region, { modal: false }) : region}</>;
}

export interface ToastProps {
  readonly toast?: ToastItemData;
  readonly variant?: ToastVariant;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function ToastRoot({
  toast: itemProp,
  variant: explicitVariant,
  className,
  style,
  children,
}: ToastProps): React.ReactElement {
  const { theme } = useKgxUi();
  const retro = useRetroLook();
  const ctx = React.useContext(ToastItemContext);
  const variant = explicitVariant ?? itemProp?.variant ?? ctx?.item.variant ?? 'default';
  const tone = TOAST_TONE[variant];
  const bg =
    variant === 'default'
      ? colorToken('surfaceElevated')
      : mixColor(colorToken('surfaceElevated'), colorToken(tone), 0.1);
  const dark = theme.mode === 'dark';
  return (
    <Row
      role="status"
      ariaLive="polite"
      align="center"
      gapPx={10}
      className={className}
      dataKind="toast"
      style={composeStyles(
        retro
          ? {
              layout: { padding: insets(retro.kind === 'classic' ? 8 : 11, 13), width: px(360) },
              ...retro.panelSurface,
              ...(retro.kind === 'luna' && !dark
                ? { material: retro.tooltipSurface.material, corners: corners(6) }
                : {}),
              ...(variant !== 'default'
                ? {
                    border:
                      retro.kind === 'acryl' || retro.kind === 'fluent'
                        ? {
                            width: 1,
                            style: 'solid',
                            color: colorToken('borderSubtle'),
                            sides: { left: { width: 3, color: colorToken(tone) } },
                          }
                        : {
                            width: retro.kind === 'metro' ? 2 : 1,
                            style: 'solid',
                            color: colorToken(tone),
                          },
                  }
                : {}),
            }
          : {
              layout: { padding: insets(12, 14), width: px(360) },
              material: new SolidMaterial(bg),
              corners: corners(theme.palette.radii.card),
              border: {
                width: 1,
                style: 'solid',
                color: variant === 'default' ? colorToken('border') : colorToken(tone),
              },
            },
        style,
      )}
    >
      {children}
    </Row>
  );
}

export function ToastIndicator({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(ToastItemContext);
  const tone = TOAST_TONE[ctx?.item.variant ?? 'default'];
  return (
    <Box
      ariaHidden
      className={className}
      style={composeStyles({ layout: { flexShrink: 0 } }, style)}
    >
      {children ??
        ctx?.item.indicator ??
        (ctx?.item.isLoading ? (
          <KgxSpinner size="sm" />
        ) : (
          <Box
            style={{
              layout: { width: px(8), height: px(8) },
              material: new SolidMaterial(colorToken(tone)),
              corners: corners(999, 'round'),
            }}
          />
        ))}
    </Box>
  );
}

export function ToastContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack
      gapPx={2}
      className={className}
      style={composeStyles({ layout: { flexGrow: 1, minWidth: px(0) } }, style)}
    >
      {children}
    </Stack>
  );
}

export function ToastTitle({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={13.5} weight={600} tone="primary" className={className} style={style}>
      {children}
    </Text>
  );
}

export function ToastDescription({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={12.5} tone="secondary" className={className} style={style}>
      {children}
    </Text>
  );
}

export function ToastActionButton({
  onPress,
  className,
  style,
  children,
}: {
  readonly onPress?: () => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Button size="sm" variant="secondary" className={className} style={style} onPress={onPress}>
      {children}
    </Button>
  );
}

export function ToastCloseButton({
  'aria-label': ownAriaLabel,
  className,
  style,
}: {
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Dismiss notification');
  const ctx = React.useContext(ToastItemContext);
  return (
    <CloseButton
      size="sm"
      aria-label={ariaLabel}
      className={className}
      style={style}
      onPress={() => ctx?.onClose()}
    />
  );
}

export const Toast = Object.assign(ToastRoot, {
  Provider: ToastProvider,
  Content: ToastContent,
  Indicator: ToastIndicator,
  Title: ToastTitle,
  Description: ToastDescription,
  ActionButton: ToastActionButton,
  CloseButton: ToastCloseButton,
});
