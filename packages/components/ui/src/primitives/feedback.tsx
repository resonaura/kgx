/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { useWritingStyle } from '../adaptive/direction.js';
import { singleOutline } from './outline.js';
import * as React from 'react';
import { insets, px, type UiStyleSpec } from '@kgx/ir';
import type {
  HostCodeProps,
  HostDisclosureProps,
  HostFormProps,
  HostTextAreaProps,
} from '@kgx/host';
import {
  codeStyles,
  INSIDE_LAYER,
  popoverStyles,
  toastStyles,
  type KgxToastTone,
} from '../styles/feedback.js';
import { fieldStyles } from '../styles/overlays.js';
import { composeStyles } from '../styles/sheet.js';
import { useKgxStyles, useKgxUi } from './context.js';
import { Box, Divider, Pressable, Row, Stack, Text } from './elements.js';
import { CodeHighlight } from './syntax/highlight.js';
import type { SyntaxTheme } from './syntax/types.js';
import { useShielded } from './kit/popup/shield.js';

export interface KgxToastEntry {
  readonly id: string;
  readonly title: string;
  readonly tone: KgxToastTone;
}

export interface KgxToastOptions {
  readonly timeout?: number;
  readonly onClose?: () => void;
}

/**
 * Pure TypeScript OOP toast queue — zero DOM/HeroUI dependencies.
 * Deduplicates and bounds visible notices across Desktop, Mobile, and Native renderers.
 */
export class KgxToastQueue {
  private items: KgxToastEntry[] = [];
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly closeCallbacks = new Map<string, () => void>();
  private readonly listeners = new Set<() => void>();
  private sequence = 0;

  constructor(private readonly maxVisible = 3) {}

  getSnapshot = (): readonly KgxToastEntry[] => this.items;

  get visibleToasts(): ReadonlyArray<{
    readonly key: string;
    readonly content: { readonly title: string; readonly variant: KgxToastTone };
  }> {
    return this.items.map((item) => ({
      key: item.id,
      content: { title: item.title, variant: item.tone },
    }));
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  add(title: string, tone: KgxToastTone = 'default', options: KgxToastOptions = {}): string {
    const id = `toast-${++this.sequence}`;
    if (options.onClose) this.closeCallbacks.set(id, options.onClose);
    const next = [...this.items, { id, title, tone }];
    if (next.length > this.maxVisible) {
      const evicted = next.shift();
      if (evicted) this.cleanupItem(evicted.id);
    }
    this.items = next;
    this.scheduleTimeout(id, options.timeout);
    this.emit();
    return id;
  }

  update(
    id: string,
    title: string,
    tone: KgxToastTone = 'default',
    options: KgxToastOptions = {},
  ): boolean {
    const index = this.items.findIndex((item) => item.id === id);
    if (index === -1) return false;
    this.items = this.items.map((item) => (item.id === id ? { id, title, tone } : item));
    this.scheduleTimeout(id, options.timeout);
    this.emit();
    return true;
  }

  remove(id: string): void {
    const existed = this.items.some((item) => item.id === id);
    if (!existed) return;
    this.items = this.items.filter((item) => item.id !== id);
    this.cleanupItem(id);
    this.emit();
  }

  clear(): void {
    for (const item of this.items) {
      this.cleanupItem(item.id);
    }
    this.items = [];
    this.emit();
  }

  destroy(): void {
    this.clear();
    this.listeners.clear();
  }

  private scheduleTimeout(id: string, timeout?: number): void {
    const existing = this.timers.get(id);
    if (existing) clearTimeout(existing);
    if (timeout && timeout > 0) {
      this.timers.set(
        id,
        setTimeout(() => this.remove(id), timeout),
      );
    }
  }

  private cleanupItem(id: string): void {
    const timer = this.timers.get(id);
    if (timer) clearTimeout(timer);
    this.timers.delete(id);
    const onClose = this.closeCallbacks.get(id);
    this.closeCallbacks.delete(id);
    onClose?.();
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export interface KgxToastRegionProps {
  readonly queue: KgxToastQueue;
  readonly className?: string;
  readonly 'aria-label'?: string;
}

export function KgxToastRegion({
  queue,
  className,
  'aria-label': ariaLabel = 'Notifications',
}: KgxToastRegionProps): React.ReactElement | null {
  const ctx = useKgxUi();
  const toasts = React.useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  const baseStyles = useKgxStyles(toastStyles, 'default');

  if (toasts.length === 0) return null;

  const region = (
    <Box
      role="region"
      ariaLabel={ariaLabel}
      className={['kgx-toast-region', className].filter(Boolean).join(' ')}
      style={baseStyles.region}
      dataKind="toast-region"
    >
      {toasts.map((item) => (
        <HausToastCard key={item.id} item={item} onDismiss={() => queue.remove(item.id)} />
      ))}
    </Box>
  );

  return <>{ctx.portal ? ctx.portal(region, { modal: false }) : region}</>;
}

function HausToastCard({
  item,
  onDismiss,
}: {
  readonly item: KgxToastEntry;
  readonly onDismiss: () => void;
}): React.ReactElement {
  const styles = useKgxStyles(toastStyles, item.tone);
  return (
    <Row role="status" className="kgx-toast" style={styles.card} dataKind="toast">
      <Box style={styles.indicator} />
      <Text style={styles.title}>{item.title}</Text>
      <Pressable ariaLabel="Dismiss notification" style={styles.closeButton} onActivate={onDismiss}>
        ×
      </Pressable>
    </Row>
  );
}

const BARE: UiStyleSpec = {
  ...INSIDE_LAYER,
  layout: { padding: insets(0), minWidth: px(0), gap: px(0) },
};

export interface KgxPopoverProps {
  readonly viewportLayer?: boolean;
  readonly viewportEdge?: 'end';
  readonly id?: string;
  readonly open: boolean;
  readonly closing?: boolean;
  readonly placement?: 'top' | 'bottom' | 'left' | 'right';
  readonly placementStrategy?: 'flip' | 'more-space';
  /**
   * The content draws the surface itself, as that of a compound menu or select does. One surface
   * inside another shows two outlines, so only the shadow and the place are left here.
   */
  readonly bare?: boolean;
  readonly align?: 'start' | 'center' | 'end';
  readonly className?: string;
  readonly anchorStyle?: UiStyleSpec;
  readonly style?: UiStyleSpec;
  readonly onOpenChange: (open: boolean) => void;
  readonly onResolvedPlacementChange?: (placement: 'top' | 'bottom' | 'left' | 'right') => void;
  readonly trigger: React.ReactNode;
  readonly children: React.ReactNode;
}

export function KgxPopover({
  viewportLayer,
  viewportEdge,
  id,
  open: wanted,
  closing = false,
  placement = 'bottom',
  placementStrategy,
  bare = false,
  align,
  className,
  anchorStyle,
  style,
  onOpenChange,
  onResolvedPlacementChange,
  trigger,
  children,
}: KgxPopoverProps): React.ReactElement {
  const ctx = useKgxUi();
  const covered = useShielded(wanted && !closing, onOpenChange);
  const open = wanted && !covered;
  const styles = useKgxStyles(popoverStyles, placement);
  const resolvedAnchorStyle = composeStyles(styles.anchor, anchorStyle);
  const surfaceStyle = composeStyles(
    styles.surface,
    bare ? BARE : undefined,
    useWritingStyle(),
    style,
  );

  React.useEffect(() => {
    if (!open || closing) return undefined;
    return ctx.host.subscribeEscape?.(() => onOpenChange(false));
  }, [open, closing, onOpenChange, ctx.host]);

  if (ctx.contentHost.renderPopover) {
    const surface = singleOutline({ style: surfaceStyle, children }, ctx);
    return ctx.contentHost.renderPopover(
      {
        id,
        open,
        closing,
        placement,
        placementStrategy,
        align,
        className,
        viewportLayer,
        viewportEdge,
        portal: ctx.portal,
        onOpenChange,
        onResolvedPlacementChange,
        anchorStyle: resolvedAnchorStyle,
        surfaceStyle: surface.style ?? surfaceStyle,
        trigger,
        children: surface.children,
      },
      ctx,
    );
  }

  return (
    <Box style={resolvedAnchorStyle} dataKind="popover-anchor">
      {trigger}
      {open && (
        <Box id={id} role="dialog" className={className} style={surfaceStyle} dataKind="popover">
          {children}
        </Box>
      )}
    </Box>
  );
}

export interface KgxMenuItem {
  readonly id: string;
  readonly label: string;
  readonly icon?: React.ReactNode;
  readonly danger?: boolean;
  readonly disabled?: boolean;
  readonly separatorBefore?: boolean;
  readonly onAction: () => void;
}

export interface KgxMenuProps {
  readonly open: boolean;
  readonly placement?: 'top' | 'bottom' | 'left' | 'right';
  readonly items: readonly KgxMenuItem[];
  readonly onOpenChange: (open: boolean) => void;
  readonly trigger: React.ReactNode;
}

export function KgxMenu({
  open,
  placement = 'bottom',
  items,
  onOpenChange,
  trigger,
}: KgxMenuProps): React.ReactElement {
  const styles = useKgxStyles(popoverStyles, placement);

  return (
    <KgxPopover open={open} placement={placement} onOpenChange={onOpenChange} trigger={trigger}>
      <Stack gapPx={2} role="menu">
        {items.map((item) => (
          <React.Fragment key={item.id}>
            {item.separatorBefore && <Divider />}
            <Pressable
              role="menuitem"
              disabled={item.disabled}
              style={item.danger ? styles.menuDanger : styles.menuItem}
              onActivate={() => {
                onOpenChange(false);
                item.onAction();
              }}
            >
              {item.icon}
              <Text tone={item.danger ? 'critical' : 'primary'} size={12.5} weight={500}>
                {item.label}
              </Text>
            </Pressable>
          </React.Fragment>
        ))}
      </Stack>
    </KgxPopover>
  );
}

export function KgxForm(props: HostFormProps): React.ReactElement {
  const ctx = useKgxUi();
  if (ctx.contentHost.renderForm) return ctx.contentHost.renderForm(props, ctx);
  if (ctx.contentHost !== ctx.host) {
    return (
      <Box
        id={props.id}
        role="form"
        className={props.className}
        dataKind="form"
        style={props.style}
      >
        {props.children}
      </Box>
    );
  }
  return ctx.host.renderForm(props, ctx);
}

export interface KgxTextAreaProps extends HostTextAreaProps {
  readonly label?: string;
  readonly description?: string;
  readonly error?: string;
}

export function KgxTextArea({
  label,
  description,
  error,
  style,
  ...rest
}: KgxTextAreaProps): React.ReactElement {
  const ctx = useKgxUi();
  const styles = useKgxStyles(fieldStyles, { error: Boolean(error), disabled: rest.disabled });
  const areaProps = {
    ...rest,
    ariaLabel: rest.ariaLabel ?? label,
    style: composeStyles(styles.input, style),
  };
  const inputEl =
    ctx.contentHost.renderTextArea?.(areaProps, ctx) ?? ctx.host.renderTextArea(areaProps, ctx);
  if (!label && !description && !error) return inputEl;
  return (
    <Stack gapPx={6}>
      {label && <Text style={styles.label}>{label}</Text>}
      {inputEl}
      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : description ? (
        <Text style={styles.description}>{description}</Text>
      ) : null}
    </Stack>
  );
}

export interface KgxCodeProps extends HostCodeProps {
  readonly language?: string;
  readonly fileName?: string;
  readonly showLineNumbers?: boolean;
  readonly highlight?: boolean;
  readonly syntaxTheme?: SyntaxTheme;
}

export function KgxCode({
  block,
  language,
  fileName,
  showLineNumbers,
  highlight,
  syntaxTheme,
  style,
  ...rest
}: KgxCodeProps): React.ReactElement {
  const ctx = useKgxUi();
  const styles = useKgxStyles(codeStyles, undefined);
  if (
    block &&
    typeof rest.children === 'string' &&
    (language !== undefined || fileName !== undefined || highlight || showLineNumbers)
  ) {
    return (
      <Box
        id={rest.id}
        dataKind="code-block"
        style={composeStyles(
          styles.block,
          { layout: { padding: insets(0), overflow: 'hidden' } },
          style,
        )}
      >
        <CodeHighlight
          code={rest.children}
          language={language}
          fileName={fileName}
          showLineNumbers={showLineNumbers}
          syntaxTheme={syntaxTheme}
        />
      </Box>
    );
  }
  const props = {
    ...rest,
    block,
    style: composeStyles(block ? styles.block : styles.inline, style),
  };
  return ctx.contentHost.renderCode?.(props, ctx) ?? ctx.host.renderCode(props, ctx);
}

function NativeDisclosureFallback(props: HostDisclosureProps): React.ReactElement {
  const [open, setOpen] = React.useState(Boolean(props.defaultOpen));
  const toggle = () => {
    const next = !open;
    setOpen(next);
    props.onToggle?.(next);
  };
  return (
    <Stack id={props.id} gapPx={0} className={props.className} style={props.style}>
      <Pressable role="button" ariaExpanded={open} onPress={toggle}>
        {typeof props.summary === 'string' ? <Text>{props.summary}</Text> : props.summary}
      </Pressable>
      {open ? props.children : null}
    </Stack>
  );
}

export function KgxDisclosure(props: HostDisclosureProps): React.ReactElement {
  const ctx = useKgxUi();
  if (ctx.contentHost.renderDisclosure) return ctx.contentHost.renderDisclosure(props, ctx);
  if (ctx.contentHost !== ctx.host) {
    return <NativeDisclosureFallback {...props} />;
  }
  return ctx.host.renderDisclosure(props, ctx);
}
