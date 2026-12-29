/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  autoLength,
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, Row, Stack, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { SegmentedControl } from '../kit/segments.js';
import { useControllable } from '../kit/controllable.js';
import { Resizable, ResizableHandle, ResizablePanel } from '../pro/navigation/resizable.js';
import { SearchField } from '../form/search-field.js';
import { useSay } from '../provider/language.js';

export interface SplitViewProps {
  readonly id?: string;
  readonly defaultSizes?: readonly number[];
  readonly minSize?: number;
  readonly minHeight?: number;
  readonly onLayout?: (sizes: readonly number[]) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function SplitViewImpl({
  id,
  orientation,
  defaultSizes,
  minSize = 18,
  minHeight = 200,
  onLayout,
  className,
  style,
  children,
}: SplitViewProps & { readonly orientation: 'horizontal' | 'vertical' }): React.ReactElement {
  const { theme } = useKgxUi();
  const panes = React.Children.toArray(children);

  return (
    <Box
      id={id}
      className={className}
      dataKind={orientation === 'horizontal' ? 'h-split-view' : 'v-split-view'}
      style={composeStyles(
        {
          layout: {
            width: pct(100),
            minHeight: px(minHeight),
            overflow: 'hidden',
            display: 'flex',
          },
          material: new SolidMaterial(colorToken('surface')),
          corners: corners(theme.palette.radii.card, 'superellipse', 1.2),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
        },
        style,
      )}
    >
      <Resizable
        orientation={orientation}
        onLayout={onLayout}
        style={{ layout: { width: pct(100), height: autoLength } }}
      >
        {panes.map((pane, idx) => (
          <React.Fragment key={React.isValidElement(pane) && pane.key != null ? pane.key : idx}>
            {idx > 0 && <ResizableHandle withIndicator />}
            <ResizablePanel
              defaultSize={
                defaultSizes?.[idx] ?? Math.round((100 / Math.max(1, panes.length)) * 100) / 100
              }
              minSize={minSize}
              style={{ layout: { padding: insets(12) } }}
            >
              {pane}
            </ResizablePanel>
          </React.Fragment>
        ))}
      </Resizable>
    </Box>
  );
}

/** Desktop horizontal split container with draggable hairline divider backed by `Resizable`. */
export function HSplitView(props: SplitViewProps): React.ReactElement {
  return <SplitViewImpl {...props} orientation="horizontal" />;
}

/** Desktop vertical split container with draggable hairline divider backed by `Resizable`. */
export function VSplitView(props: SplitViewProps): React.ReactElement {
  return <SplitViewImpl {...props} orientation="vertical" />;
}

export interface SearchScopeOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
}

export interface SearchableProps<S extends string = string> {
  readonly id?: string;
  readonly query?: string;
  readonly defaultQuery?: string;
  readonly onQueryChange?: (query: string) => void;
  readonly prompt?: string;
  readonly scopes?: readonly SearchScopeOption<S>[];
  readonly scope?: S;
  readonly defaultScope?: S;
  readonly onScopeChange?: (scope: S) => void;
  readonly suggestions?: readonly string[];
  readonly onSuggestionSelect?: (suggestion: string) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?:
    React.ReactNode | ((state: { readonly query: string; readonly scope?: S }) => React.ReactNode);
}

/** Declarative searchable container pairing a top search bar, optional scope selector, and live suggestions. */
export function Searchable<S extends string = string>({
  id,
  query: controlledQuery,
  defaultQuery = '',
  onQueryChange,
  prompt: ownPrompt,
  scopes,
  scope: controlledScope,
  defaultScope,
  onScopeChange,
  suggestions = [],
  onSuggestionSelect,
  className,
  style,
  children,
}: SearchableProps<S>): React.ReactElement {
  const t = useSay();
  const prompt = ownPrompt ?? t('Search');
  const { theme } = useKgxUi();
  const [query, setQuery] = useControllable(controlledQuery, defaultQuery, onQueryChange);
  const initialScope = defaultScope ?? scopes?.[0]?.value ?? ('' as S);
  const [scope, setScope] = useControllable<S>(controlledScope, initialScope, onScopeChange);

  const filteredSuggestions = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || suggestions.length === 0) return [];
    return suggestions
      .filter((s) => s.toLowerCase().includes(q) && s.toLowerCase() !== q)
      .slice(0, 4);
  }, [query, suggestions]);

  const body =
    typeof children === 'function'
      ? children({ query, scope: scopes && scopes.length > 0 ? scope : undefined })
      : children;

  return (
    <Stack
      id={id}
      gapPx={10}
      className={className}
      dataKind="searchable"
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      <Stack gapPx={8} style={{ layout: { width: pct(100) } }}>
        <SearchField value={query} placeholder={prompt} aria-label={prompt} onChange={setQuery} />
        {scopes && scopes.length > 0 && (
          <SegmentedControl<S>
            aria-label={t('Search scope')}
            value={scope}
            onChange={setScope}
            items={scopes.map((item) => ({ value: item.value, label: item.label }))}
          />
        )}
        {filteredSuggestions.length > 0 && (
          <Row
            gapPx={6}
            wrap
            style={{
              layout: { padding: insets(6, 8) },
              material: new SolidMaterial(colorToken('surfaceSecondary')),
              corners: corners(theme.palette.radii.field),
              border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
            }}
          >
            {filteredSuggestions.map((item) => (
              <Pressable
                key={item}
                onActivate={() => {
                  setQuery(item);
                  onSuggestionSelect?.(item);
                }}
                style={{
                  layout: {
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: px(4),
                    padding: insets(3, 8),
                  },
                  material: new SolidMaterial(colorToken('surface')),
                  corners: corners(999, 'round'),
                  border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
                  cursor: 'pointer',
                  states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
                }}
              >
                <KgxIcon name="search" size={11} />
                <Text size={12} tone="secondary">
                  {item}
                </Text>
              </Pressable>
            ))}
          </Row>
        )}
      </Stack>
      <Box style={{ layout: { width: pct(100) } }}>{body}</Box>
    </Stack>
  );
}
