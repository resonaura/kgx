/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import type { UiStyleSpec } from '@kgx/ir';
import { DEFAULT_SCROLL_SHADOW_SIZE_PX, type SystemDialogHandle } from '@kgx/host';
import { composeStyles } from '../../styles/sheet.js';
import { type ControlSize } from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box, Heading, Row, ScrollView, Stack } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { GlassRim } from '../glass-rim.js';
import { windowContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { resolveWindowChrome } from '../../tokens/chrome.js';
import { WindowTitleBar } from '../navigation/window.js';
import { designDialog, dialogTitleStyle } from '../../design/dialog.js';
import { DecorationLayer } from '../../design/layer.js';
import { useModalSpringPresence } from './alert.js';
import { Button, type ButtonProps } from './button.js';
import { GlassWithinContext, ModalControlSizeContext, useControllable } from './controllable.js';
import {
  createDialogVibrancyMaterial,
  DialogDragFrame,
  readDialogHeightPx,
  readDialogMaxWidthPx,
  stripIndependentDialogLimits,
  useSystemDialogHost,
  useSystemDialogPortal,
} from './popup/dialog-surface.js';
import { useSay } from '../provider/language.js';

interface ModalWithinValue {
  readonly titleId: string;
  readonly close: () => void;
}

const ModalWithinContext = React.createContext<ModalWithinValue | null>(null);

function useModalContext(partName: string): ModalWithinValue {
  const val = React.useContext(ModalWithinContext);
  if (!val) throw new Error(`${partName} must be used within a Modal`);
  return val;
}

export function ModalHeader({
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
      className={className}
      justify="between"
      align="center"
      gapPx={12}
      style={composeStyles({ layout: { padding: insets(16, 20, 12, 20), flexShrink: 0 } }, style)}
    >
      {children}
    </Row>
  );
}

export function ModalTitle({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const modal = useModalContext('ModalTitle');
  const { design } = useKgxUi();
  return (
    <Heading
      id={modal.titleId}
      level={2}
      size={17}
      weight={600}
      className={className}
      style={design ? composeStyles(dialogTitleStyle(design), style) : style}
    >
      {children}
    </Heading>
  );
}

export function ModalAction({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box className={className} style={composeStyles({ layout: { flexShrink: 0 } }, style)}>
      {children}
    </Box>
  );
}

export function ModalClose({ children, icon, onClick, ...rest }: ButtonProps): React.ReactElement {
  const t = useSay();
  const modal = useModalContext('ModalClose');
  const crossOnly = children == null && icon == null;
  const crossGlyph = <KgxIcon name="close" size={15} strokeWidth={1.75} />;

  return (
    <Button
      aria-label={crossOnly ? t('Close') : rest['aria-label']}
      icon={crossOnly ? crossGlyph : icon}
      size={crossOnly ? 'md' : rest.size}
      onClick={() => {
        onClick?.();
        modal.close();
      }}
      {...rest}
    >
      {children}
    </Button>
  );
}

export function ModalBody({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <ScrollView
      orientation="vertical"
      shadowSizePx={DEFAULT_SCROLL_SHADOW_SIZE_PX}
      className={className}
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: 'column',
            flexGrow: 1,
            flexShrink: 1,
            minHeight: px(0),
            padding: insets(4, 20, 18, 20),
          },
        },
        style,
      )}
    >
      {children}
    </ScrollView>
  );
}

export function ModalFooter({ className, style, children }: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      className={className}
      justify="end"
      align="center"
      gapPx={8}
      style={composeStyles(
        { layout: { padding: insets(12, 20, 18, 20), flexShrink: 0 }, border: { width: 0.5, style: 'solid', color: colorToken('separator') } },
        style,
      )}
    >
      {children}
    </Row>
  );
}

export interface ModalProps {
  readonly id?: string;
  readonly open?: boolean;
  readonly defaultOpen?: boolean;
  readonly title?: React.ReactNode;
  readonly closeButton?: boolean;
  readonly action?: React.ReactNode;
  readonly footer?: React.ReactNode;
  readonly dismissible?: boolean;
  readonly size?: ControlSize;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onOpenChange?: (open: boolean) => void;
  readonly children?: React.ReactNode;
}

const isPart = (node: React.ReactNode, partType: unknown): node is React.ReactElement<{ children?: React.ReactNode }> =>
  React.isValidElement(node) && node.type === partType;

function ModalRoot(props: ModalProps): React.ReactElement | null {
  const {
    id, open: controlled, defaultOpen = false, title, closeButton = true,
    action, footer, dismissible = true, size, 'aria-label': ariaLabel,
    className, style, onOpenChange, children,
  } = props;
  const ctx = useKgxUi();
  const systemHost = useSystemDialogHost();
  const windowSkin = useSkin(windowContract.name);
  const autoId = React.useId();
  const baseId = id ?? autoId;
  const [open, setOpen] = useControllable(controlled, defaultOpen, onOpenChange);
  const { shown, progress } = useModalSpringPresence(open, ctx.viewport.reducedMotion);

  React.useEffect(() => {
    if (systemHost !== null || !shown || !open || !dismissible) return undefined;
    return ctx.host.subscribeEscape?.(() => setOpen(false));
  }, [ctx.host, dismissible, open, setOpen, shown, systemHost]);

  const maxWidthPx = readDialogMaxWidthPx(
    style,
    size === 'lg' ? 680 : size === 'sm' ? 420 : 540,
  );
  const preferredHeightPx = readDialogHeightPx(
    style,
    size === 'lg' ? 560 : size === 'sm' ? 340 : 480,
  );
  const vibrancyMaterial = createDialogVibrancyMaterial(
    ctx.theme,
    ctx.viewport.reducedTransparency,
  );
  const motionBlur =
    !ctx.viewport.reducedMotion && progress < 0.995
      ? Number(((1 - progress) * 5).toFixed(2))
      : undefined;

  const list = shown ? React.Children.toArray(children) : [];
  const customHeader = list.find((n) => isPart(n, ModalHeader));
  const customFooter = list.find((n) => isPart(n, ModalFooter));
  const customBody = list.find((n) => isPart(n, ModalBody));

  const windowChromeResolved = resolveWindowChrome(
    ctx.windowChrome,
    windowSkin.kind('controls') === 'skin',
  );
  const useWindowTitleBar =
    windowChromeResolved.useSkinControls || ctx.windowChrome?.buttons === 'classic';
  const header =
    customHeader ??
    (useWindowTitleBar && (title != null || closeButton || action != null) ? (
      <WindowTitleBar
        title={title}
        titleId={baseId + '-title'}
        actions={action}
        controls={closeButton ? { closeOnly: true, onClose: () => setOpen(false) } : undefined}
      />
    ) : title != null || closeButton || action != null ? (
      <ModalHeader>
        {action != null && closeButton ? <ModalClose /> : null}
        {title != null ? <ModalTitle>{title}</ModalTitle> : <Box />}
        {action != null ? <ModalAction>{action}</ModalAction> : closeButton ? <ModalClose /> : null}
      </ModalHeader>
    ) : null);

  const body = customBody ?? (
    <ModalBody>
      <Stack gapPx={12}>
        {list.filter((n) => !isPart(n, ModalHeader) && !isPart(n, ModalFooter))}
      </Stack>
    </ModalBody>
  );

  const foot = customFooter ?? (footer != null ? <ModalFooter>{footer}</ModalFooter> : null);
  const within: ModalWithinValue = {
    titleId: `${baseId}-title`,
    close: () => {
      if (open) setOpen(false);
    },
  };

  const panelCorners = corners(30, 'superellipse', 1.4);
  const designed =
    shown && ctx.design
      ? designDialog({
          design: ctx.design,
          progress,
          backdropStructure: {
            layout: {
              position: 'fixed',
              inset: insets(0),
              zIndex: 80,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: insets(20),
            },
          },
          kitBackdrop: {
            material: new SolidMaterial(
              colorToken('backdrop', Number((0.48 * progress).toFixed(3))),
            ),
          },
          structure: {
            layout: {
              position: 'relative',
              zIndex: 0,
              display: 'flex',
              direction: 'column',
              width: pct(100),
              maxWidth: px(maxWidthPx),
              // The frame around it has the limit; a share of a share would cut every dialog.
              flexShrink: 1,
              minHeight: px(0),
              overflow: 'hidden',
            },
            opacity: Math.min(1, progress / 0.6),
            transform: { scale: Number((0.92 + 0.08 * progress).toFixed(3)) },
            ...(motionBlur !== undefined ? { blur: motionBlur } : {}),
          },
          kitLook: {
            corners: panelCorners,
            border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
            shadows: [{ offsetX: 0, offsetY: 22, blurRadius: 56, color: colorToken('shadow') }],
          },
          kitMaterial: vibrancyMaterial,
          kitRim: ctx.viewport.reducedTransparency
            ? null
            : { preset: 'panel', radiusPx: 30, opacity: 0.74 },
        })
      : undefined;

  const renderPanel = (handle?: SystemDialogHandle): React.ReactElement => {
    const compositorBacked = handle?.compositorBackdrop === true;
    const independent = handle?.independent === true;
    return (
      <DialogDragFrame handle={handle} maxWidthPx={maxWidthPx} maxHeightPct={88}>
        <GlassWithinContext.Provider value={true}>
          <ModalControlSizeContext.Provider value={size}>
            <ModalWithinContext.Provider value={within}>
              <Box
                id={baseId}
                role="dialog"
                ariaModal
                ariaLabel={ariaLabel}
                ariaLabelledBy={ariaLabel == null && title != null ? within.titleId : undefined}
                className={className}
                stopPropagation
                style={composeStyles(
                  compositorBacked
                    ? {
                        layout: {
                          position: 'relative',
                          zIndex: 0,
                          display: 'flex',
                          direction: 'column',
                          width: pct(100),
                          ...(independent ? { height: pct(100), minHeight: px(0) } : {}),
                          overflow: 'hidden',
                        },
                      }
                    : (designed?.panel ?? {
                        layout: {
                          position: 'relative',
                          zIndex: 0,
                          display: 'flex',
                          direction: 'column',
                          width: pct(100),
                          ...(independent
                            ? { height: pct(100), minHeight: px(0) }
                            : { maxWidth: px(maxWidthPx), flexShrink: 1, minHeight: px(0) }),
                          overflow: 'hidden',
                        },
                        corners: panelCorners,
                        border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
                        shadows: [
                          { offsetX: 0, offsetY: 22, blurRadius: 56, color: colorToken('shadow') },
                        ],
                        opacity: independent ? 1 : Math.min(1, progress / 0.6),
                        ...(independent
                          ? {}
                          : {
                              transform: { scale: Number((0.92 + 0.08 * progress).toFixed(3)) },
                              ...(motionBlur !== undefined ? { blur: motionBlur } : {}),
                            }),
                      }),
                  independent ? stripIndependentDialogLimits(style) : style,
                )}
              >
                <Box
                  ariaHidden
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: insets(0),
                      zIndex: -1,
                      overflow: 'hidden',
                    },
                    corners: compositorBacked
                      ? corners(0)
                      : (style?.corners ??
                        (designed ? (designed.panel.corners ?? corners(0)) : panelCorners)),
                    material: compositorBacked
                      ? new SolidMaterial(transparentColor)
                      : designed
                        ? designed.material
                        : vibrancyMaterial,
                    pointerEvents: 'none',
                  }}
                />
                {header}
                {body}
                {foot}
                {!compositorBacked &&
                  (designed ? (
                    <DecorationLayer decoration={designed.decoration} />
                  ) : (
                    !ctx.viewport.reducedTransparency && (
                      <GlassRim preset="panel" radiusPx={30} opacity={0.74} />
                    )
                  ))}
              </Box>
            </ModalWithinContext.Provider>
          </ModalControlSizeContext.Provider>
        </GlassWithinContext.Provider>
      </DialogDragFrame>
    );
  };

  const hosted = useSystemDialogPortal(
    open
      ? {
          id: baseId,
          kind: 'modal',
          title: typeof title === 'string' ? title : ariaLabel,
          dismissible,
          maxWidth: maxWidthPx,
          preferredHeight: preferredHeightPx,
          onClose: () => {
            if (open) setOpen(false);
          },
          render: renderPanel,
        }
      : null,
  );

  if (!shown || hosted) return null;

  const modalNode = (
    <Box
      style={
        designed?.backdrop ?? {
          layout: {
            position: 'fixed',
            inset: insets(0),
            zIndex: 80,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: insets(20),
          },
          material: new SolidMaterial(colorToken('backdrop', Number((0.48 * progress).toFixed(3)))),
        }
      }
      onBackdropPress={() => {
        if (dismissible && open) setOpen(false);
      }}
      stopPropagation
    >
      {renderPanel()}
    </Box>
  );

  return <>{ctx.portal ? ctx.portal(modalNode) : modalNode}</>;
}

export const Modal = Object.assign(ModalRoot, {
  Header: ModalHeader,
  Title: ModalTitle,
  Action: ModalAction,
  Close: ModalClose,
  Body: ModalBody,
  Footer: ModalFooter,
});
