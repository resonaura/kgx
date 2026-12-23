/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { colorToken, corners, insets, pct, px } from '@kgx/ir';
import { SolidMaterial } from '@kgx/ir';
import type { UiStyleSpec } from '@kgx/ir';
import { DEFAULT_SCROLL_SHADOW_SIZE_PX } from '@kgx/host';
import { composeStyles } from '../../styles/sheet.js';
import { createGlassSurfaceMaterial, type ControlSize } from '../../tokens/controls.js';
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
  const modal = useModalContext('ModalClose');
  const crossOnly = children == null && icon == null;
  const crossGlyph = <KgxIcon name="close" size={15} strokeWidth={1.75} />;

  return (
    <Button
      aria-label={crossOnly ? 'Close' : rest['aria-label']}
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

export function ModalFooter({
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
      justify="end"
      align="center"
      gapPx={8}
      style={composeStyles(
        {
          layout: { padding: insets(12, 20, 18, 20), flexShrink: 0 },
          border: { width: 0.5, style: 'solid', color: colorToken('separator') },
        },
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

const isPart = (
  node: React.ReactNode,
  partType: unknown,
): node is React.ReactElement<{ children?: React.ReactNode }> =>
  React.isValidElement(node) && node.type === partType;

function ModalRoot({
  id,
  open: controlled,
  defaultOpen = false,
  title,
  closeButton = true,
  action,
  footer,
  dismissible = true,
  size,
  'aria-label': ariaLabel,
  className,
  style,
  onOpenChange,
  children,
}: ModalProps): React.ReactElement | null {
  const ctx = useKgxUi();
  const windowSkin = useSkin(windowContract.name);
  const autoId = React.useId();
  const baseId = id ?? autoId;
  const [open, setOpen] = useControllable(controlled, defaultOpen, onOpenChange);
  const { shown, progress } = useModalSpringPresence(open, ctx.viewport.reducedMotion);

  React.useEffect(() => {
    if (!shown || !open || !dismissible) return undefined;
    return ctx.host.subscribeEscape?.(() => setOpen(false));
  }, [ctx.host, dismissible, open, setOpen, shown]);

  if (!shown) return null;

  const list = React.Children.toArray(children);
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
  const designed = ctx.design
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
          material: new SolidMaterial(colorToken('backdrop', Number((0.48 * progress).toFixed(3)))),
        },
        structure: {
          layout: {
            position: 'relative',
            zIndex: 0,
            display: 'flex',
            direction: 'column',
            width: pct(100),
            maxWidth: px(520),
            maxHeight: pct(88),
            overflow: 'hidden',
          },
          opacity: Math.min(1, progress / 0.6),
          transform: { scale: Number((0.92 + 0.08 * progress).toFixed(3)) },
        },
        kitLook: {
          corners: panelCorners,
          border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
          shadows: [{ offsetX: 0, offsetY: 22, blurRadius: 56, color: colorToken('shadow') }],
        },
        kitMaterial: createGlassSurfaceMaterial(ctx.theme, {
          variant: 'regular',
          rimPreset: 'none',
          reducedTransparency: ctx.viewport.reducedTransparency,
        }),
        kitRim: ctx.viewport.reducedTransparency
          ? null
          : { preset: 'panel', radiusPx: 30, opacity: 0.74 },
      })
    : undefined;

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
                designed?.panel ?? {
                  layout: {
                    position: 'relative',
                    zIndex: 0,
                    display: 'flex',
                    direction: 'column',
                    width: pct(100),
                    maxWidth: px(520),
                    maxHeight: pct(88),
                    overflow: 'hidden',
                  },
                  corners: corners(30, 'superellipse', 1.4),
                  border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
                  shadows: [
                    { offsetX: 0, offsetY: 22, blurRadius: 56, color: colorToken('shadow') },
                  ],
                  opacity: Math.min(1, progress / 0.6),
                  transform: { scale: Number((0.92 + 0.08 * progress).toFixed(3)) },
                },
                style,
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
                  corners:
                    style?.corners ??
                    (designed ? (designed.panel.corners ?? corners(0)) : panelCorners),
                  material: designed
                    ? designed.material
                    : createGlassSurfaceMaterial(ctx.theme, {
                        variant: 'regular',
                        rimPreset: 'none',
                        reducedTransparency: ctx.viewport.reducedTransparency,
                      }),
                  pointerEvents: 'none',
                }}
              />
              {header}
              {body}
              {foot}
              {designed ? (
                <DecorationLayer decoration={designed.decoration} />
              ) : (
                !ctx.viewport.reducedTransparency && (
                  <GlassRim preset="panel" radiusPx={30} opacity={0.74} />
                )
              )}
            </Box>
          </ModalWithinContext.Provider>
        </ModalControlSizeContext.Provider>
      </GlassWithinContext.Provider>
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
