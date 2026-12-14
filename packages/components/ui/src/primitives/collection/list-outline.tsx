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
import type { HostBounds } from '@kgx/host';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, CanvasSurface, Pressable, Stack, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { Button } from '../kit/button.js';
import { useControllable } from '../kit/controllable.js';
import { AlertDialog } from '../overlay/dialogs.js';

export interface OutlineNode<T = unknown> {
  readonly id: string;
  readonly label: React.ReactNode;
  readonly icon?: string;
  readonly data?: T;
  readonly children?: readonly OutlineNode<T>[];
}

function OutlineBranch<T>({
  node,
  depth,
  expanded,
  selectedId,
  toggleExpand,
  onSelect,
  renderRow,
}: {
  readonly node: OutlineNode<T>;
  readonly depth: number;
  readonly expanded: ReadonlySet<string>;
  readonly selectedId?: string | null;
  readonly toggleExpand: (id: string) => void;
  readonly onSelect?: (node: OutlineNode<T>) => void;
  readonly renderRow?: (node: OutlineNode<T>, depth: number) => React.ReactNode;
}): React.ReactElement {
  const hasChildren = Boolean(node.children && node.children.length > 0);
  const isOpen = expanded.has(node.id);
  const isSelected = selectedId === node.id;

  return (
    <Stack gapPx={1} style={{ layout: { width: pct(100) } }}>
      <Pressable
        role="treeitem"
        ariaExpanded={hasChildren ? isOpen : undefined}
        ariaSelected={isSelected}
        onActivate={() => {
          if (hasChildren) toggleExpand(node.id);
          onSelect?.(node);
        }}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(6),
            width: pct(100),
            padding: insets(6, 10, 6, 10 + depth * 16),
          },
          material: new SolidMaterial(
            isSelected ? colorToken('selectionHighlight') : transparentColor,
          ),
          corners: corners(6),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: 'pointer',
          states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
        }}
      >
        {hasChildren ? (
          <KgxIcon name={isOpen ? 'chevron-down' : 'chevron-right'} size={13} />
        ) : (
          <Box style={{ layout: { width: px(13), flexShrink: 0 } }} />
        )}
        {node.icon && <KgxIcon name={node.icon} size={14} />}
        <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
          {renderRow ? (
            renderRow(node, depth)
          ) : (
            <Text size={13} weight={isSelected ? 600 : 400} tone="primary">
              {node.label}
            </Text>
          )}
        </Box>
      </Pressable>
      {hasChildren &&
        isOpen &&
        node.children?.map((child) => (
          <OutlineBranch
            key={child.id}
            node={child}
            depth={depth + 1}
            expanded={expanded}
            selectedId={selectedId}
            toggleExpand={toggleExpand}
            onSelect={onSelect}
            renderRow={renderRow}
          />
        ))}
    </Stack>
  );
}

/** Hierarchical recursive tree view supporting expand/collapse chevrons and single selection. */
export function OutlineGroup<T = unknown>({
  id,
  data,
  expandedIds: controlledExpanded,
  defaultExpandedIds,
  onExpandedChange,
  selectedId: controlledSelected,
  onSelectionChange,
  renderRow,
  className,
  style,
}: {
  readonly id?: string;
  readonly data: readonly OutlineNode<T>[];
  readonly expandedIds?: ReadonlySet<string>;
  readonly defaultExpandedIds?: readonly string[];
  readonly onExpandedChange?: (ids: Set<string>) => void;
  readonly selectedId?: string | null;
  readonly onSelectionChange?: (node: OutlineNode<T>) => void;
  readonly renderRow?: (node: OutlineNode<T>, depth: number) => React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const [localExpanded, setLocalExpanded] = React.useState<Set<string>>(
    () => new Set(defaultExpandedIds ?? data.map((d) => d.id)),
  );
  const [localSelected, setLocalSelected] = React.useState<string | null>(null);
  const expanded = controlledExpanded ?? localExpanded;
  const selectedId = controlledSelected !== undefined ? controlledSelected : localSelected;

  const toggleExpand = React.useCallback(
    (nodeId: string) => {
      const next = new Set(expanded);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      if (controlledExpanded === undefined) setLocalExpanded(next);
      onExpandedChange?.(next);
    },
    [controlledExpanded, expanded, onExpandedChange],
  );

  const handleSelect = React.useCallback(
    (node: OutlineNode<T>) => {
      if (controlledSelected === undefined) setLocalSelected(node.id);
      onSelectionChange?.(node);
    },
    [controlledSelected, onSelectionChange],
  );

  return (
    <Stack
      id={id}
      role="tree"
      gapPx={2}
      className={className}
      dataKind="outline-group"
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      {data.map((node) => (
        <OutlineBranch
          key={node.id}
          node={node}
          depth={0}
          expanded={expanded}
          selectedId={selectedId}
          toggleExpand={toggleExpand}
          onSelect={handleSelect}
          renderRow={renderRow}
        />
      ))}
    </Stack>
  );
}

export type ListStyle = 'plain' | 'insetGrouped' | 'sidebar';

/** Styled row container supporting `plain`, `insetGrouped`, and `sidebar` list appearances and selection. */
export function List({
  id,
  listStyle = 'insetGrouped',
  className,
  style,
  children,
}: {
  readonly id?: string;
  readonly listStyle?: ListStyle;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const isBoxed = listStyle === 'insetGrouped';
  return (
    <Stack
      id={id}
      role="list"
      gapPx={isBoxed ? 4 : 2}
      className={className}
      dataKind="list"
      style={composeStyles(
        isBoxed
          ? {
              layout: { width: pct(100), padding: insets(8) },
              material: new SolidMaterial(colorToken('surfaceSecondary')),
              corners: corners(theme.palette.radii.card),
              border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
            }
          : { layout: { width: pct(100) } },
        style,
      )}
    >
      {children}
    </Stack>
  );
}

/** Interactive row inside `List` with optional selected highlight and trailing accessory slot. */
export function ListRow({
  isSelected = false,
  trailing,
  onSelect,
  className,
  style,
  children,
}: {
  readonly isSelected?: boolean;
  readonly trailing?: React.ReactNode;
  readonly onSelect?: () => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Pressable
      role="listitem"
      ariaSelected={isSelected}
      disabled={!onSelect}
      onActivate={onSelect}
      className={className}
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            gap: px(10),
            width: pct(100),
            padding: insets(8, 12),
          },
          material: new SolidMaterial(
            isSelected ? colorToken('selectionHighlight') : colorToken('surface'),
          ),
          corners: corners(8),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: onSelect ? 'pointer' : 'default',
          states: onSelect
            ? { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } }
            : undefined,
        },
        style,
      )}
    >
      <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>{children}</Box>
      {trailing !== undefined ? <Box style={{ layout: { flexShrink: 0 } }}>{trailing}</Box> : null}
    </Pressable>
  );
}

export interface ConfirmationAction {
  readonly id: string;
  readonly label: string;
  readonly role?: 'default' | 'destructive' | 'cancel';
  readonly onPress?: () => void;
}

/** Modal action confirmation dialog composing `@kgx/ui` `AlertDialog`. */
export function ConfirmationDialog({
  title,
  message,
  isPresented: controlledOpen,
  defaultPresented = false,
  onPresentedChange,
  actions,
}: {
  readonly title: string;
  readonly message?: string;
  readonly isPresented?: boolean;
  readonly defaultPresented?: boolean;
  readonly onPresentedChange?: (open: boolean) => void;
  readonly actions: readonly ConfirmationAction[];
}): React.ReactElement {
  const [open, setOpen] = useControllable(controlledOpen, defaultPresented, onPresentedChange);
  const hasDestructive = actions.some((a) => a.role === 'destructive');
  return (
    <AlertDialog isOpen={open} onOpenChange={setOpen} status={hasDestructive ? 'danger' : 'accent'}>
      <AlertDialog.Backdrop>
        <AlertDialog.Container size="sm">
          <AlertDialog.Header>
            <AlertDialog.Heading>{title}</AlertDialog.Heading>
          </AlertDialog.Header>
          {message && (
            <AlertDialog.Body>
              <Text size={13.5} tone="secondary">
                {message}
              </Text>
            </AlertDialog.Body>
          )}
          <AlertDialog.Footer>
            {actions.map((act) => (
              <Button
                key={act.id}
                size="sm"
                variant={
                  act.role === 'destructive'
                    ? 'danger'
                    : act.role === 'cancel'
                      ? 'ghost'
                      : 'secondary'
                }
                onPress={() => {
                  act.onPress?.();
                  setOpen(false);
                }}
              >
                {act.label}
              </Button>
            ))}
          </AlertDialog.Footer>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  );
}

/** Scheduled periodic view re-rendering children on an explicit interval while honoring `reducedMotion`. */
export function TimelineView({
  intervalMs = 1000,
  paused = false,
  children,
}: {
  readonly intervalMs?: number;
  readonly paused?: boolean;
  readonly children: (ctx: { readonly date: Date }) => React.ReactNode;
}): React.ReactElement {
  const { viewport } = useKgxUi();
  const [now, setNow] = React.useState(() => new Date());

  React.useEffect(() => {
    if (paused || viewport.reducedMotion || intervalMs <= 0) return undefined;
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs, paused, viewport.reducedMotion]);

  return <>{children({ date: now })}</>;
}

const useIsoLayoutEffect = typeof document !== 'undefined' ? React.useLayoutEffect : React.useEffect;

/** Immediate-mode 2D vector drawing canvas over `CanvasSurface`. */
export function Canvas({
  width = 320,
  height = 180,
  onDraw,
  'aria-label': ariaLabel = 'Drawing canvas',
  className,
  style,
}: {
  readonly width?: number;
  readonly height?: number;
  readonly onDraw: (
    ctx: CanvasRenderingContext2D,
    size: { readonly width: number; readonly height: number },
  ) => void;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const { viewport } = useKgxUi();
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [measured, setMeasured] = React.useState({ width, height });

  const dpr = Math.max(1, viewport.dpr);
  const pixelWidth = Math.max(1, Math.round(measured.width * dpr));
  const pixelHeight = Math.max(1, Math.round(measured.height * dpr));

  useIsoLayoutEffect(() => {
    const el = canvasRef.current;
    if (!el || typeof el.getContext !== 'function') return;
    if (el.width !== pixelWidth) el.width = pixelWidth;
    if (el.height !== pixelHeight) el.height = pixelHeight;
    const ctx2d = el.getContext('2d');
    if (!ctx2d) return;
    ctx2d.save();
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2d.clearRect(0, 0, measured.width, measured.height);
    onDraw(ctx2d, measured);
    ctx2d.restore();
    const presentable = el as HTMLCanvasElement & { flush?: () => void; present?: () => void };
    if (typeof presentable.present === 'function') presentable.present();
    else presentable.flush?.();
  }, [dpr, measured, onDraw, pixelHeight, pixelWidth]);

  const handleSize = React.useCallback((b: { readonly width: number; readonly height: number }) => {
    const nextW = Math.round(b.width);
    const nextH = Math.round(b.height);
    if (nextW > 0 && nextH > 0) {
      setMeasured((prev) =>
        prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH },
      );
    }
  }, []);

  return (
    <Box
      className={className}
      dataKind="canvas"
      onBoundsChange={(b: HostBounds) => handleSize(b)}
      style={composeStyles({ layout: { width: px(width), height: px(height) } }, style)}
    >
      <CanvasSurface
        canvasRef={canvasRef}
        contextKind="2d"
        width={pixelWidth}
        height={pixelHeight}
        ariaLabel={ariaLabel}
        onLayout={handleSize}
        style={{ layout: { width: pct(100), height: pct(100) } }}
      />
    </Box>
  );
}
