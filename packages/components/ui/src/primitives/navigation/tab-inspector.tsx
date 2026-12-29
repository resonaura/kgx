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
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, Row, Stack, Text } from '../elements.js';
import { Badge } from '../display/badge-chip.js';
import { KgxIcon } from '../icons/lucide.js';
import type { IconSource } from '../icons/types.js';
import { Button } from '../kit/button.js';
import { useControllable } from '../kit/controllable.js';
import { Separator } from '../layout/separator.js';
import { normalizeSystemIcon } from '../layout/style-context.js';
import { Tabs } from './tabs.js';
import { useSay } from '../provider/language.js';

export interface TabViewItem {
  readonly id: string;
  readonly label: string;
  readonly icon?: IconSource;
  readonly badge?: string | number;
  readonly disabled?: boolean;
  readonly content: React.ReactNode;
}

/** Tabbed, paged, or sidebar-adaptable multi-view container composing `@kgx/ui` `Tabs`. */
export function TabView({
  id,
  items,
  selection: controlled,
  defaultSelection,
  onSelectionChange,
  tabViewStyle = 'automatic',
  className,
  style,
}: {
  readonly id?: string;
  readonly items: readonly TabViewItem[];
  readonly selection?: string;
  readonly defaultSelection?: string;
  readonly onSelectionChange?: (id: string) => void;
  readonly tabViewStyle?: 'automatic' | 'sidebarAdaptable' | 'tabBarOnly' | 'page';
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const t = useSay();
  const initial = defaultSelection ?? items[0]?.id ?? '';
  const [selected, setSelected] = useControllable(controlled, initial, onSelectionChange);
  if (tabViewStyle === 'page') {
    const active = items.find((i) => i.id === selected) ?? items[0];
    return (
      <Stack
        id={id}
        gapPx={10}
        align="center"
        className={className}
        dataKind="tab-view"
        style={style}
      >
        <Box style={{ layout: { width: pct(100) } }}>{active?.content}</Box>
        <Row role="tablist" align="center" gapPx={6}>
          {items.map((item) => {
            const isCurrent = item.id === active?.id;
            return (
              <Pressable
                key={item.id}
                role="tab"
                ariaSelected={isCurrent}
                ariaLabel={item.label}
                disabled={item.disabled}
                onActivate={() => !item.disabled && setSelected(item.id)}
                style={{
                  layout: { width: px(isCurrent ? 18 : 7), height: px(7) },
                  material: new SolidMaterial(
                    isCurrent ? colorToken('accent') : colorToken('textMuted'),
                  ),
                  opacity: isCurrent ? 1 : 0.35,
                  corners: corners(999, 'round'),
                  border: { width: 0, style: 'none', color: transparentColor },
                  cursor: 'pointer',
                  transitionMs: 140,
                }}
              />
            );
          })}
        </Row>
      </Stack>
    );
  }
  const orientation = tabViewStyle === 'sidebarAdaptable' ? 'vertical' : 'horizontal';
  return (
    <Tabs
      id={id}
      orientation={orientation}
      selectedKey={selected}
      onSelectionChange={setSelected}
      className={className}
      style={style}
    >
      <Tabs.List aria-label={t('Tab views')}>
        {items.map((item) => (
          <Tabs.Tab key={item.id} id={item.id} isDisabled={item.disabled}>
            <Row align="center" gapPx={6}>
              {item.icon !== undefined && (
                <KgxIcon icon={normalizeSystemIcon(item.icon)} size={13} />
              )}
              <Text size={13}>{item.label}</Text>
              {item.badge !== undefined && (
                <Badge size="sm" variant="soft" color="accent">
                  {item.badge}
                </Badge>
              )}
            </Row>
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {items.map((item) => (
        <Tabs.Panel key={item.id} id={item.id}>
          {item.content}
        </Tabs.Panel>
      ))}
    </Tabs>
  );
}

/** Trailing collapsible detail inspector pane paired alongside primary content. */
export function Inspector({
  id,
  isPresented: controlledOpen,
  defaultPresented = true,
  onPresentedChange,
  title: ownTitle,
  inspectorWidth = 260,
  inspector,
  className,
  style,
  children,
}: {
  readonly id?: string;
  readonly isPresented?: boolean;
  readonly defaultPresented?: boolean;
  readonly onPresentedChange?: (open: boolean) => void;
  readonly title?: string;
  readonly inspectorWidth?: number;
  readonly inspector: React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const title = ownTitle ?? t('Inspector');
  const { theme } = useKgxUi();
  const [open, setOpen] = useControllable(controlledOpen, defaultPresented, onPresentedChange);

  return (
    <Row
      id={id}
      align="stretch"
      gapPx={0}
      className={className}
      dataKind="inspector"
      style={composeStyles(
        {
          layout: { width: pct(100), overflow: 'hidden' },
          material: new SolidMaterial(colorToken('surface')),
          corners: corners(theme.palette.radii.card),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
        },
        style,
      )}
    >
      <Stack gapPx={8} style={{ layout: { flexGrow: 1, minWidth: px(0), padding: insets(14) } }}>
        <Row justify="end" style={{ layout: { width: pct(100) } }}>
          <Button
            size="sm"
            variant={open ? 'secondary' : 'outline'}
            icon={<KgxIcon name="info" size={14} />}
            onPress={() => setOpen(!open)}
          >
            {open ? t('Hide Inspector') : t('Show Inspector')}
          </Button>
        </Row>
        {children}
      </Stack>
      {open && (
        <Stack
          gapPx={8}
          style={{
            layout: { width: px(inspectorWidth), flexShrink: 0, padding: insets(12) },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides: { left: { width: 1, color: colorToken('borderSubtle') } },
            },
          }}
        >
          <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
            <Text size={12.5} weight={600} tone="muted">
              {title}
            </Text>
          </Row>
          <Separator />
          {inspector}
        </Stack>
      )}
    </Row>
  );
}
