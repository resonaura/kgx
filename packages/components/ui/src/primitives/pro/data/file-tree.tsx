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
import type { ControlSize } from '../../../tokens/controls.js';
import { Box, Pressable, Stack, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import {
  useCollectionSelection,
  type CollectionKey,
  type SelectionMode,
} from '../../collection/selection.js';
import { useSay } from '../../provider/language.js';

export interface FileTreeNode {
  readonly id: string;
  readonly name: string;
  readonly isLeaf?: boolean;
  readonly children?: readonly FileTreeNode[];
}

interface FileTreeCtx {
  readonly expandedKeys: ReadonlySet<CollectionKey>;
  readonly toggleExpand: (key: CollectionKey) => void;
  readonly isSelected: (key: CollectionKey) => boolean;
  readonly toggleSelect: (key: CollectionKey) => void;
  readonly showGuideLines: boolean;
  readonly size: ControlSize;
  readonly onMove?: (sourceKey: CollectionKey, targetKey: CollectionKey) => void;
  readonly dragSourceRef: React.MutableRefObject<CollectionKey | null>;
}

const FileTreeContext = React.createContext<FileTreeCtx | null>(null);
const DepthContext = React.createContext<number>(0);

export function useFileTree() {
  return React.useContext(FileTreeContext);
}

export function useFileTreeDrag() {
  const ft = React.useContext(FileTreeContext);
  return {
    startDrag: (key: CollectionKey) => {
      if (ft) ft.dragSourceRef.current = key;
    },
    dropOn: (targetKey: CollectionKey) => {
      if (!ft || ft.dragSourceRef.current == null) return;
      const src = ft.dragSourceRef.current;
      ft.dragSourceRef.current = null;
      if (src !== targetKey) ft.onMove?.(src, targetKey);
    },
  };
}

export interface FileTreeProps {
  readonly id?: string;
  readonly selectionMode?: SelectionMode;
  readonly selectedKeys?: 'all' | Iterable<CollectionKey>;
  readonly defaultSelectedKeys?: 'all' | Iterable<CollectionKey>;
  readonly onSelectionChange?: (keys: 'all' | Set<CollectionKey>) => void;
  readonly expandedKeys?: Iterable<CollectionKey>;
  readonly defaultExpandedKeys?: Iterable<CollectionKey>;
  readonly onExpandedChange?: (keys: Set<CollectionKey>) => void;
  readonly showGuideLines?: boolean;
  readonly size?: ControlSize;
  readonly onMove?: (sourceKey: CollectionKey, targetKey: CollectionKey) => void;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function FileTreeRoot({
  id,
  selectionMode = 'single',
  selectedKeys,
  defaultSelectedKeys,
  onSelectionChange,
  expandedKeys: controlledExp,
  defaultExpandedKeys,
  onExpandedChange,
  showGuideLines = true,
  size = 'md',
  onMove,
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: FileTreeProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('File tree');
  const sel = useCollectionSelection({
    selectionMode,
    selectedKeys,
    defaultSelectedKeys,
    onSelectionChange,
  });
  const [uncontrolledExp, setUncontrolledExp] = React.useState<Set<CollectionKey>>(() =>
    defaultExpandedKeys ? new Set(defaultExpandedKeys) : new Set(),
  );
  const expandedKeys = React.useMemo(
    () => (controlledExp !== undefined ? new Set(controlledExp) : uncontrolledExp),
    [controlledExp, uncontrolledExp],
  );
  const toggleExpand = (key: CollectionKey) => {
    const next = new Set(expandedKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    if (controlledExp === undefined) setUncontrolledExp(next);
    onExpandedChange?.(next);
  };
  const dragSourceRef = React.useRef<CollectionKey | null>(null);

  return (
    <FileTreeContext.Provider
      value={{
        expandedKeys,
        toggleExpand,
        isSelected: sel.isSelected,
        toggleSelect: sel.toggleKey,
        showGuideLines,
        size,
        onMove,
        dragSourceRef,
      }}
    >
      <Stack
        id={id}
        role="tree"
        ariaLabel={ariaLabel}
        gapPx={2}
        className={className}
        dataKind="file-tree"
        style={style}
      >
        {children}
      </Stack>
    </FileTreeContext.Provider>
  );
}

export function FileTreeItem({
  id,
  title,
  icon,
  isLeaf,
  className,
  style,
  children,
}: {
  readonly id: CollectionKey;
  readonly title: React.ReactNode;
  readonly icon?: React.ReactNode;
  readonly isLeaf?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ft = React.useContext(FileTreeContext);
  const depth = React.useContext(DepthContext);
  const hasChildren = React.Children.count(children) > 0;
  const leaf = isLeaf ?? !hasChildren;
  const expanded = Boolean(ft?.expandedKeys.has(id));
  const selected = Boolean(ft?.isSelected(id));
  const rowH = ft?.size === 'lg' ? 34 : ft?.size === 'sm' ? 24 : 28;

  return (
    <Stack gapPx={1} className={className} dataKind="file-tree-item" style={style}>
      <Pressable
        role="treeitem"
        ariaSelected={selected}
        ariaExpanded={leaf ? undefined : expanded}
        onPointerDown={() => {
          if (ft) ft.dragSourceRef.current = id;
        }}
        onPointerUp={() => {
          const src = ft?.dragSourceRef.current;
          if (ft) ft.dragSourceRef.current = null;
          if (src != null && src !== id) ft?.onMove?.(src, id);
        }}
        onActivate={() => {
          ft?.toggleSelect(id);
          if (!leaf) ft?.toggleExpand(id);
        }}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(6),
            width: pct(100),
            minHeight: px(rowH),
            padding: insets(3, 8, 3, 8 + depth * 16),
          },
          material: new SolidMaterial(
            selected ? colorToken('selectionHighlight') : transparentColor,
          ),
          corners: corners(6),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: 'pointer',
          states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
        }}
      >
        {!leaf ? (
          <FileTreeIndicator expanded={expanded} />
        ) : (
          <Box style={{ layout: { width: px(12), flexShrink: 0 } }} />
        )}
        <Box ariaHidden style={{ typography: { color: colorToken('textMuted') } }}>
          {icon ?? <KgxIcon name={leaf ? 'file' : 'folder'} size={14} strokeWidth={1.55} />}
        </Box>
        <Text size={13} weight={selected ? 600 : 400} tone={selected ? 'primary' : 'secondary'}>
          {title}
        </Text>
      </Pressable>
      {!leaf && expanded && (
        <DepthContext.Provider value={depth + 1}>
          <Stack
            gapPx={1}
            style={
              ft?.showGuideLines
                ? {
                    layout: { margin: { left: px(13 + depth * 16) } },
                    border: {
                      width: 0,
                      style: 'solid',
                      color: transparentColor,
                      sides: { left: { width: 1, color: colorToken('borderSubtle') } },
                    },
                  }
                : undefined
            }
          >
            {children}
          </Stack>
        </DepthContext.Provider>
      )}
    </Stack>
  );
}

export function FileTreeIndicator({
  expanded = false,
}: {
  readonly expanded?: boolean;
}): React.ReactElement {
  return (
    <Box ariaHidden style={{ typography: { color: colorToken('textMuted') } }}>
      <KgxIcon name={expanded ? 'chevron-down' : 'chevron-right'} size={12} strokeWidth={1.8} />
    </Box>
  );
}

export function FileTreeSection({
  title,
  children,
}: {
  readonly title?: React.ReactNode;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack gapPx={4}>
      {title != null && <FileTreeHeader>{title}</FileTreeHeader>}
      {children}
    </Stack>
  );
}

export function FileTreeHeader({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box className={className} style={composeStyles({ layout: { padding: insets(4, 8) } }, style)}>
      <Text size={11.5} weight={600} tone="muted">
        {children}
      </Text>
    </Box>
  );
}

export const FileTree = Object.assign(FileTreeRoot, {
  Item: FileTreeItem,
  Indicator: FileTreeIndicator,
  Section: FileTreeSection,
  Header: FileTreeHeader,
});
