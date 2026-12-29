/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { composeStyles } from '../../../styles/sheet.js';
import { Box } from '../../elements.js';
import { useSay } from '../../provider/language.js';

interface ResizableCtx {
  readonly orientation: 'horizontal' | 'vertical';
  readonly sizes: readonly number[];
  readonly resizeBy: (handleIndex: number, deltaPx: number) => void;
  readonly toggleCollapse: (panelIndex: number) => void;
  readonly containerSize: number;
}

const ResizableContext = React.createContext<ResizableCtx | null>(null);
const PanelIndexContext = React.createContext<number>(0);

export interface ResizableProps {
  readonly id?: string;
  readonly orientation?: 'horizontal' | 'vertical';
  readonly autoSaveId?: string;
  readonly onLayout?: (sizes: readonly number[]) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function ResizableRoot({
  id,
  orientation = 'horizontal',
  onLayout,
  className,
  style,
  children,
}: ResizableProps): React.ReactElement {
  const nodes = React.Children.toArray(children);
  const panelNodes = nodes.filter((n) => React.isValidElement(n) && n.type === ResizablePanel);
  const initialSizes = React.useMemo(() => {
    const count = Math.max(1, panelNodes.length);
    return panelNodes.map((n) => {
      const p = (n as React.ReactElement<ResizablePanelProps>).props;
      return p.defaultSize ?? Math.round((100 / count) * 100) / 100;
    });
  }, [panelNodes.length]);

  const [sizes, setSizes] = React.useState<number[]>(initialSizes);
  const containerSizeRef = React.useRef(600);

  const resizeBy = React.useCallback(
    (handleIndex: number, deltaPx: number) => {
      const totalPx = Math.max(100, containerSizeRef.current);
      const deltaPct = (deltaPx / totalPx) * 100;
      setSizes((prev) => {
        const a = prev[handleIndex];
        const b = prev[handleIndex + 1];
        if (a === undefined || b === undefined) return prev;
        const pA = (panelNodes[handleIndex] as React.ReactElement<ResizablePanelProps> | undefined)
          ?.props;
        const pB = (
          panelNodes[handleIndex + 1] as React.ReactElement<ResizablePanelProps> | undefined
        )?.props;
        const minA = pA?.minSize ?? 10;
        const maxA = pA?.maxSize ?? 90;
        const minB = pB?.minSize ?? 10;
        const maxB = pB?.maxSize ?? 90;
        const nextA = Math.max(minA, Math.min(maxA, a + deltaPct));
        const actualDelta = nextA - a;
        const nextB = Math.max(minB, Math.min(maxB, b - actualDelta));
        const finalA = a + (b - nextB);
        const next = [...prev];
        next[handleIndex] = Number(finalA.toFixed(2));
        next[handleIndex + 1] = Number(nextB.toFixed(2));
        onLayout?.(next);
        return next;
      });
    },
    [onLayout, panelNodes],
  );

  const toggleCollapse = React.useCallback(
    (panelIndex: number) => {
      const p = (panelNodes[panelIndex] as React.ReactElement<ResizablePanelProps> | undefined)
        ?.props;
      if (!p?.collapsible) return;
      const collapsedSize = p.collapsedSize ?? 0;
      setSizes((prev) => {
        const cur = prev[panelIndex] ?? 0;
        const next = [...prev];
        if (cur <= collapsedSize + 1) {
          const restore = p.defaultSize ?? 30;
          const sibling = panelIndex + 1 < next.length ? panelIndex + 1 : panelIndex - 1;
          next[panelIndex] = restore;
          if (sibling >= 0) next[sibling] = Math.max(10, (next[sibling] ?? 50) - (restore - cur));
        } else {
          const sibling = panelIndex + 1 < next.length ? panelIndex + 1 : panelIndex - 1;
          if (sibling >= 0) next[sibling] = (next[sibling] ?? 50) + (cur - collapsedSize);
          next[panelIndex] = collapsedSize;
        }
        onLayout?.(next);
        return next;
      });
    },
    [onLayout, panelNodes],
  );

  let panelIdx = 0;
  let handleIdx = 0;

  return (
    <ResizableContext.Provider
      value={{
        orientation,
        sizes,
        resizeBy,
        toggleCollapse,
        containerSize: containerSizeRef.current,
      }}
    >
      <Box
        id={id}
        className={className}
        dataKind="resizable"
        onLayout={(s) => {
          const dim = orientation === 'horizontal' ? s.width : s.height;
          if (dim > 0) containerSizeRef.current = dim;
        }}
        style={composeStyles(
          {
            layout: {
              display: 'flex',
              direction: orientation === 'horizontal' ? 'row' : 'column',
              width: pct(100),
              height: pct(100),
              overflow: 'hidden',
            },
          },
          style,
        )}
      >
        {nodes.map((child, idx) => {
          if (React.isValidElement(child) && child.type === ResizablePanel) {
            const i = panelIdx++;
            return (
              <PanelIndexContext.Provider key={child.key ?? idx} value={i}>
                {child}
              </PanelIndexContext.Provider>
            );
          }
          if (React.isValidElement(child) && child.type === ResizableHandle) {
            const h = handleIdx++;
            return React.cloneElement(
              child as React.ReactElement<{ readonly _handleIndex?: number }>,
              {
                key: child.key ?? idx,
                _handleIndex: h,
              },
            );
          }
          return child;
        })}
      </Box>
    </ResizableContext.Provider>
  );
}

export interface ResizablePanelProps {
  readonly id?: string;
  readonly defaultSize?: number;
  readonly minSize?: number;
  readonly maxSize?: number;
  readonly collapsible?: boolean;
  readonly collapsedSize?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

export function ResizablePanel({
  id,
  className,
  style,
  children,
}: ResizablePanelProps): React.ReactElement {
  const ctx = React.useContext(ResizableContext);
  const idx = React.useContext(PanelIndexContext);
  const sizePct = ctx?.sizes[idx] ?? 50;
  const horizontal = ctx?.orientation !== 'vertical';
  return (
    <Box
      id={id}
      className={className}
      dataKind="resizable-panel"
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: 'column',
            // As high as the row, also where that has the height of what is in it.
            alignSelf: 'stretch',
            ...(horizontal ? { width: pct(sizePct) } : { height: pct(sizePct) }),
            overflow: 'hidden',
            minWidth: px(0),
            minHeight: px(0),
          },
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export function ResizableHandle({
  withIndicator = false,
  disabled = false,
  _handleIndex = 0,
  className,
  style,
  children,
}: {
  readonly withIndicator?: boolean;
  readonly variant?: 'default' | 'subtle';
  readonly disabled?: boolean;
  readonly _handleIndex?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const ctx = React.useContext(ResizableContext);
  const horizontal = ctx?.orientation !== 'vertical';
  const lastPosRef = React.useRef<number | null>(null);

  return (
    <Box
      role="separator"
      ariaLabel={t('Resize panel')}
      className={className}
      dataKind="resizable-handle"
      onPointerDownEvent={(ev: HostSurfacePointerEvent) => {
        if (disabled) return;
        ev.setPointerCapture();
        lastPosRef.current = horizontal ? ev.clientX : ev.clientY;
      }}
      onPointerMoveEvent={(ev: HostSurfacePointerEvent) => {
        if (lastPosRef.current === null || disabled) return;
        const cur = horizontal ? ev.clientX : ev.clientY;
        const delta = cur - lastPosRef.current;
        if (delta !== 0) {
          lastPosRef.current = cur;
          ctx?.resizeBy(_handleIndex, delta);
        }
      }}
      onPointerUpEvent={() => {
        lastPosRef.current = null;
      }}
      onPointerCancel={() => {
        lastPosRef.current = null;
      }}
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            alignSelf: 'stretch',
            ...(horizontal ? { width: px(6) } : { height: px(6) }),
            flexShrink: 0,
          },
          material: new SolidMaterial(colorToken('borderSubtle')),
          cursor: disabled ? 'default' : 'grab',
        },
        style,
      )}
    >
      {children ?? (withIndicator ? <ResizableIndicator /> : null)}
    </Box>
  );
}

export function ResizableIndicator({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const ctx = React.useContext(ResizableContext);
  const horizontal = ctx?.orientation !== 'vertical';
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="resizable-indicator"
      style={composeStyles(
        {
          layout: { width: horizontal ? px(4) : px(28), height: horizontal ? px(28) : px(4) },
          material: new SolidMaterial(colorToken('textMuted')),
          corners: corners(999, 'round'),
          border: { width: 0, style: 'none', color: transparentColor },
        },
        style,
      )}
    />
  );
}

export const Resizable = Object.assign(ResizableRoot, {
  Panel: ResizablePanel,
  Handle: ResizableHandle,
  Indicator: ResizableIndicator,
});
