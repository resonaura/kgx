/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Window } from '../../window.js';
import { Box, Pressable, Row, Stack, Text, TextInput } from '../../../elements.js';
import { KgxIcon, type KgxIconProps } from '../../../icons/lucide.js';
import { ActionMenu } from '../../../kit/menu.js';
import { fileSortMenu } from '../toolbar.js';
import { FileIcon, FilePreview } from '../preview.js';
import {
  ExplorerBreadcrumbs,
  ExplorerTreePane,
  formatExplorerStatus,
  runMenuCommand,
  viewModeMenuEntries,
  type RetroExplorerProps,
} from './shared.js';

function FluentCommandButton({
  label,
  icon,
  chevron,
  active,
  primary,
  iconOnly,
  onPress,
}: {
  readonly label: string;
  readonly icon?: KgxIconProps['icon'];
  readonly chevron?: boolean;
  readonly active?: boolean;
  readonly primary?: boolean;
  readonly iconOnly?: boolean;
  readonly onPress?: () => void;
}) {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      ariaPressed={active}
      disabled={!onPress}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(6),
          height: px(32),
          width: iconOnly ? px(32) : undefined,
          padding: iconOnly ? insets(0) : insets(0, 10),
          flexShrink: 0,
        },
        corners: corners(4),
        material: new SolidMaterial(
          active
            ? colorToken('selectionHighlight')
            : primary
              ? colorToken('controlFill')
              : transparentColor,
        ),
        border: primary
          ? {
              width: 1,
              style: 'solid',
              color: colorToken('borderSubtle'),
              sides: { bottom: { width: 1, color: colorToken('border') } },
            }
          : { width: 0, style: 'none', color: transparentColor },
        opacity: onPress ? 1 : 0.38,
        states: {
          hover: { material: new SolidMaterial(colorToken('surfaceHover')) },
          pressed: { material: new SolidMaterial(colorToken('surfaceActive')) },
        },
      }}
    >
      {icon && (
        <KgxIcon
          icon={icon}
          size={15}
          color={active || primary ? colorToken('accent') : colorToken('textPrimary')}
        />
      )}
      {!iconOnly && (
        <Text size={12.5} weight={primary || active ? 600 : 400}>
          {label}
        </Text>
      )}
      {chevron && <KgxIcon name="chevron-down" size={11} color={colorToken('textSecondary')} />}
    </Pressable>
  );
}

function FluentNavButton({
  label,
  icon,
  onPress,
}: {
  readonly label: string;
  readonly icon: KgxIconProps['icon'];
  readonly onPress?: () => void;
}) {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      disabled={!onPress}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(28),
          height: px(28),
          padding: insets(0),
          flexShrink: 0,
        },
        corners: corners(4),
        material: new SolidMaterial(transparentColor),
        opacity: onPress ? 1 : 0.35,
        states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
      }}
    >
      <KgxIcon icon={icon} size={14} color={colorToken('textPrimary')} />
    </Pressable>
  );
}

/** Windows 11 Fluent 2 / WinUI 3 File Explorer: Command Bar (no Ribbon), Mica Alt sidebar, 4/8px radii. */
export function FluentFileExplorer(props: RetroExplorerProps) {
  const [sortOpen, setSortOpen] = React.useState(false);
  const [viewOpen, setViewOpen] = React.useState(false);
  const [showPreview, setShowPreview] = React.useState(false);

  const commands = props.rawMenu ?? [];
  const refresh = runMenuCommand(commands, 'refresh');
  const newFolder = runMenuCommand(commands, 'new folder');
  const focused = props.selected ?? props.current;

  return (
    <Window
      height={props.height}
      controls={props.windowControls}
      icon={<FileIcon item={props.current} size={15} />}
      title={props.current.name}
      style={props.style}
    >
      <Stack gapPx={0} style={{ layout: { width: pct(100), flexGrow: 1, minHeight: px(0) } }}>
        <Row
          align="center"
          gapPx={6}
          style={{
            layout: { height: px(42), flexShrink: 0, padding: insets(6, 10) },
            material: new SolidMaterial(colorToken('surface')),
          }}
        >
          <Row align="center" gapPx={2} style={{ layout: { flexShrink: 0 } }}>
            <FluentNavButton label="Back" icon="arrow-left" onPress={props.onBack} />
            <FluentNavButton label="Forward" icon="arrow-right" onPress={props.onForward} />
            <FluentNavButton label="Up" icon="arrow-up" onPress={props.onUp} />
            <FluentNavButton label="Refresh" icon="refresh" onPress={refresh} />
          </Row>
          <Row
            align="center"
            gapPx={6}
            style={{
              layout: { height: px(30), flexGrow: 1, minWidth: px(0), padding: insets(0, 10) },
              corners: corners(4),
              material: new SolidMaterial(colorToken('card')),
              border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
            }}
          >
            <ExplorerBreadcrumbs path={props.path} onNavigate={props.onNavigate} />
          </Row>
          <Row
            align="center"
            gapPx={6}
            style={{
              layout: { width: px(208), height: px(30), padding: insets(0, 10), flexShrink: 0 },
              corners: corners(4),
              material: new SolidMaterial(colorToken('card')),
              border: {
                width: 1,
                style: 'solid',
                color: colorToken('borderSubtle'),
                sides: { bottom: { width: 1, color: colorToken('controlBorderActive') } },
              },
            }}
          >
            <TextInput
              ariaLabel="Search files"
              value={props.search}
              onChange={props.onSearchChange}
              placeholder={`Search ${props.current.name}`}
              style={{
                layout: { width: px(0), flexGrow: 1, height: px(22), padding: insets(0) },
                typography: { size: 12.5, color: colorToken('textPrimary') },
                material: new SolidMaterial(transparentColor),
                border: { width: 0, style: 'none', color: transparentColor },
              }}
            />
            <KgxIcon name="search" size={13} color={colorToken('textSecondary')} />
          </Row>
        </Row>
        <Row
          role="toolbar"
          ariaLabel="Command bar"
          align="center"
          justify="between"
          gapPx={6}
          style={{
            layout: { height: px(46), flexShrink: 0, padding: insets(0, 10) },
            material: new SolidMaterial(colorToken('surface')),
            border: {
              width: 0,
              style: 'solid',
              color: colorToken('separator'),
              sides: {
                top: { width: 1, color: colorToken('separator') },
                bottom: { width: 1, color: colorToken('separator') },
              },
            },
          }}
        >
          <Row align="center" gapPx={4}>
            <FluentCommandButton label="New" icon="plus" primary onPress={newFolder} />
            <Box
              ariaHidden
              style={{
                layout: { width: px(1), height: px(20), flexShrink: 0, margin: insets(0, 4) },
                material: new SolidMaterial(colorToken('separator')),
              }}
            />
            <FluentCommandButton
              label="Cut"
              icon="layers"
              iconOnly
              onPress={runMenuCommand(commands, 'cut')}
            />
            <FluentCommandButton
              label="Copy"
              icon="copy"
              iconOnly
              onPress={runMenuCommand(commands, 'copy')}
            />
            <FluentCommandButton
              label="Paste"
              icon="clipboard"
              iconOnly
              onPress={runMenuCommand(commands, 'paste')}
            />
            <FluentCommandButton
              label="Rename"
              icon="pencil"
              iconOnly
              onPress={runMenuCommand(commands, 'rename')}
            />
            <FluentCommandButton
              label="Share"
              icon="share"
              iconOnly
              onPress={
                props.onShare && props.selected ? () => props.onShare?.(props.selected!) : undefined
              }
            />
            <FluentCommandButton
              label="Delete"
              icon="trash"
              iconOnly
              onPress={runMenuCommand(commands, 'trash')}
            />
            <Box
              ariaHidden
              style={{
                layout: { width: px(1), height: px(20), flexShrink: 0, margin: insets(0, 4) },
                material: new SolidMaterial(colorToken('separator')),
              }}
            />
            <ActionMenu
              open={sortOpen}
              onOpenChange={setSortOpen}
              aria-label="Sort"
              items={fileSortMenu(props.sort, props.onSortChange)}
              trigger={
                <FluentCommandButton
                  label="Sort"
                  icon="list"
                  chevron
                  onPress={() => setSortOpen(!sortOpen)}
                />
              }
            />
            <ActionMenu
              open={viewOpen}
              onOpenChange={setViewOpen}
              aria-label="View"
              items={viewModeMenuEntries(props.mode, props.onModeChange, {
                icons: 'Large icons',
                list: 'Details',
                columns: 'Columns',
                gallery: 'Gallery',
              })}
              trigger={
                <FluentCommandButton
                  label="View"
                  icon="layout-grid"
                  chevron
                  onPress={() => setViewOpen(!viewOpen)}
                />
              }
            />
          </Row>
          <FluentCommandButton
            label="Details"
            icon="eye"
            active={showPreview}
            onPress={() => setShowPreview(!showPreview)}
          />
        </Row>
        <Row
          align="stretch"
          gapPx={0}
          style={{
            layout: { flexGrow: 1, minHeight: px(0) },
            material: new SolidMaterial(colorToken('surfaceSecondary', 0.85)),
          }}
        >
          {props.locations && (
            <ExplorerTreePane
              sections={props.locations}
              currentId={props.current.id}
              onNavigate={props.onNavigate}
              width={props.sidebarWidth ?? 196}
              indicator="pill"
              style={{
                material: new SolidMaterial(transparentColor),
                border: {
                  width: 0,
                  style: 'solid',
                  color: colorToken('separator'),
                  sides: { right: { width: 1, color: colorToken('separator') } },
                },
              }}
            />
          )}
          <Stack
            gapPx={0}
            style={{
              layout: {
                flexGrow: 1,
                minWidth: px(0),
                minHeight: px(0),
                overflow: 'hidden',
                padding: insets(6),
              },
              material: new SolidMaterial(colorToken('surface')),
            }}
          >
            {props.banner?.(props.current)}
            {props.viewContent}
          </Stack>
          {showPreview && (
            <Box
              style={{
                layout: { width: px(224), flexShrink: 0, minHeight: px(0), margin: insets(8) },
                corners: corners(8),
                material: new SolidMaterial(colorToken('card')),
                border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
              }}
            >
              {props.preview ? (
                props.preview(focused)
              ) : (
                <FilePreview item={focused} compact onTag={props.onTag} />
              )}
            </Box>
          )}
        </Row>
        <Row
          ariaLabel="Path"
          align="center"
          justify="between"
          style={{
            layout: { height: px(28), flexShrink: 0, padding: insets(0, 12) },
            material: new SolidMaterial(colorToken('surface')),
            border: {
              width: 0,
              style: 'solid',
              color: colorToken('separator'),
              sides: { top: { width: 1, color: colorToken('separator') } },
            },
          }}
        >
          <Text size={11.5} tone="secondary">
            {formatExplorerStatus(props.items, props.selected)}
          </Text>
          <Row align="center" gapPx={2}>
            <FluentNavButton
              label="Details"
              icon="list"
              onPress={() => props.onModeChange('list')}
            />
            <FluentNavButton
              label="Large icons"
              icon="layout-grid"
              onPress={() => props.onModeChange('icons')}
            />
          </Row>
        </Row>
      </Stack>
    </Window>
  );
}
