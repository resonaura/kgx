/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { WindowTitleBar } from '../navigation/window.js';
import { dialogContract, windowContract } from '@kgx/contracts';
import { SkinRim, useSkin } from '../../design/skin.js';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import type { HostKeyEvent, SystemDialogHandle } from '@kgx/host';
import type { UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { useRetroLook } from '../../tokens/retro.js';
import { Box, Heading, Row, Text } from '../elements.js';
import { GlassWithinContext, useControllable } from './controllable.js';
import {
  createDialogVibrancyMaterial,
  DialogDragFrame,
  readDialogMaxWidthPx,
  stripIndependentDialogLimits,
  useSystemDialogHost,
  useSystemDialogPortal,
} from './popup/dialog-surface.js';
import { themedEntranceTransform, useThemedPresence } from './popup/motion.js';

export function useModalSpringPresence(open: boolean, reducedMotion: boolean) {
  const { shown, progress } = useThemedPresence(open, reducedMotion, {
    enterStiffness: 520,
    enterDamping: 42,
    exitStiffness: 900,
    exitDamping: 60,
  });
  return { shown, progress };
}

export interface AlertDialogProps {
  readonly id?: string;
  readonly open?: boolean;
  readonly defaultOpen?: boolean;
  readonly title?: React.ReactNode;
  readonly description?: React.ReactNode;
  readonly actions?: React.ReactNode;
  readonly dismissible?: boolean;
  /** Takes the keys while it is open. Leave it out where a field inside does so. */
  readonly autoFocus?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onOpenChange?: (open: boolean) => void;
  readonly children?: React.ReactNode;
}

/**
 * Floating Vibrancy alert dialog that swells into place (`520/42` spring),
 * shrinks away cleanly on close (`900/60` spring), can be dragged anywhere on screen,
 * and breaks out of calling app windows whenever a `SystemDialogHost` is active.
 */
export function AlertDialog({
  id,
  open: controlled,
  defaultOpen = false,
  title,
  description,
  actions,
  dismissible = true,
  autoFocus = false,
  className,
  style,
  onOpenChange,
  children,
}: AlertDialogProps): React.ReactElement | null {
  const ctx = useKgxUi();
  const retro = useRetroLook();
  const systemHost = useSystemDialogHost();
  const windowSkin = useSkin(windowContract.name);
  const caption = title != null && windowSkin.kind('controls') === 'skin';
  const skin = useSkin(dialogContract.name, { kind: 'alert' });
  const autoId = React.useId();
  const baseId = id ?? autoId;
  const [open, setOpen] = useControllable(controlled, defaultOpen, onOpenChange);
  const { shown, progress } = useModalSpringPresence(open, ctx.viewport.reducedMotion);

  React.useEffect(() => {
    if (systemHost !== null || !shown || !open || !dismissible) return undefined;
    return ctx.host.subscribeEscape?.(() => setOpen(false));
  }, [ctx.host, dismissible, open, setOpen, shown, systemHost]);

  const surface = React.useRef<unknown>(null);
  const waits = autoFocus && shown && open;
  React.useEffect(() => {
    const { current: node } = surface;
    if (!waits || typeof node !== 'object' || node === null) return;
    if ('focus' in node && typeof node.focus === 'function') node.focus();
  }, [waits]);

  const maxWidthPx = readDialogMaxWidthPx(style, 320);
  const motionBlur =
    !ctx.viewport.reducedMotion && retro?.motion.mode !== 'instant' && progress < 0.995
      ? Number(((1 - progress) * 5).toFixed(2))
      : undefined;

  const renderCard = (handle?: SystemDialogHandle): React.ReactElement => {
    const compositorBacked = handle?.compositorBackdrop === true;
    const independent = handle?.independent === true;
    return (
      <DialogDragFrame handle={handle} maxWidthPx={maxWidthPx}>
        <GlassWithinContext.Provider value={true}>
          <Box
            id={baseId}
            role={dismissible ? 'dialog' : 'alertdialog'}
            ariaModal
            {...(autoFocus
              ? {
                  boxRef: surface,
                  tabIndex: -1,
                  onKeyDown: (event: HostKeyEvent) => {
                    if (event.key !== 'Escape' || !dismissible) return;
                    event.preventDefault();
                    event.stopPropagation();
                    setOpen(false);
                  },
                }
              : {})}
            ariaLabelledBy={title != null ? `${baseId}-title` : undefined}
            ariaDescribedBy={description != null ? `${baseId}-desc` : undefined}
            className={className}
            stopPropagation
            style={composeStyles(
              skin.style(
                'surface',
                {
                  layout: {
                    position: 'relative',
                    display: 'flex',
                    direction: 'column',
                    gap: px(12),
                    width: pct(100),
                    ...(independent
                      ? { minHeight: pct(100), flexGrow: 1 }
                      : { maxWidth: px(maxWidthPx), overflow: 'hidden' }),
                    padding: insets(20),
                  },
                  material: compositorBacked
                    ? new SolidMaterial(transparentColor)
                    : createDialogVibrancyMaterial(ctx.theme, ctx.viewport.reducedTransparency),
                  ...(compositorBacked
                    ? {}
                    : {
                        corners: corners(26, 'superellipse', 1.4),
                        border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
                        shadows: [
                          { offsetX: 0, offsetY: 18, blurRadius: 48, color: colorToken('shadow') },
                        ],
                      }),
                  opacity:
                    independent || retro?.motion.mode === 'instant'
                      ? 1
                      : Math.min(1, progress / 0.6),
                  ...(independent
                    ? {}
                    : {
                        transform: themedEntranceTransform(progress, retro?.motion, 0.92),
                        ...(motionBlur !== undefined ? { blur: motionBlur } : {}),
                      }),
                },
                ['overlay', 'surface', 'card'],
              ),
              independent ? stripIndependentDialogLimits(style) : style,
            )}
          >
            {caption ? (
              <WindowTitleBar
                title={title}
                titleId={baseId + '-title'}
                style={{ layout: { margin: insets(-20, -20, 4, -20) } }}
                controls={
                  dismissible ? { closeOnly: true, onClose: () => setOpen(false) } : undefined
                }
              />
            ) : (
              title != null && (
                <Heading
                  id={`${baseId}-title`}
                  level={2}
                  size={17}
                  weight={600}
                  {...(skin.design ? { style: skin.style('title', {}) } : {})}
                >
                  {title}
                </Heading>
              )
            )}
            {description != null && (
              <Text id={`${baseId}-desc`} asParagraph size={13.5} tone="secondary">
                {description}
              </Text>
            )}
            {children}
            {actions != null && (
              <Row gapPx={8} justify="end" style={{ layout: { margin: insets(4, 0, 0, 0) } }}>
                {actions}
              </Row>
            )}
            {!compositorBacked && !ctx.viewport.reducedTransparency && (
              <SkinRim skin={skin} preset="panel" radiusPx={26} opacity={0.72} />
            )}
          </Box>
        </GlassWithinContext.Provider>
      </DialogDragFrame>
    );
  };

  const hosted = useSystemDialogPortal(
    open
      ? {
          id: baseId,
          kind: 'alert',
          title: typeof title === 'string' ? title : undefined,
          dismissible,
          maxWidth: maxWidthPx,
          onClose: () => {
            if (open) setOpen(false);
          },
          render: renderCard,
        }
      : null,
  );

  if (!shown || hosted) return null;

  const dialog = (
    <Box
      style={skin.backdrop(
        {
          layout: {
            position: 'fixed',
            inset: insets(0),
            zIndex: 80,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: insets(20),
          },
          material: new SolidMaterial(colorToken('backdrop', Number((0.45 * progress).toFixed(3)))),
        },
        progress,
      )}
      onBackdropPress={() => {
        if (dismissible && open) setOpen(false);
      }}
      stopPropagation
    >
      {renderCard()}
    </Box>
  );

  return <>{ctx.portal ? ctx.portal(dialog) : dialog}</>;
}

export const KgxAlertDialog = AlertDialog;
