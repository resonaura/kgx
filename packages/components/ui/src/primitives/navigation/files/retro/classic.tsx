/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Window } from '../../window.js';
import { Box, Pressable, Row, Stack, Text, TextInput } from '../../../elements.js';
import { KgxIcon, type KgxIconProps } from '../../../icons/lucide.js';
import { ActionMenu } from '../../../kit/menu.js';
import { FileIcon } from '../preview.js';
import {
  buildStandardMenus,
  buildWindowsPath,
  ExplorerMenuBar,
  ExplorerTreePane,
  formatExplorerStatus,
  runMenuCommand,
  viewModeMenuEntries,
  type RetroExplorerProps,
} from './shared.js';

const bevelRaised = [
  { offsetX: 1, offsetY: 1, blurRadius: 0, color: colorToken('materialRim'), inset: true },
  { offsetX: -1, offsetY: -1, blurRadius: 0, color: colorToken('materialEdge'), inset: true },
  { offsetX: 2, offsetY: 2, blurRadius: 0, color: colorToken('borderSubtle'), inset: true },
  { offsetX: -2, offsetY: -2, blurRadius: 0, color: colorToken('border'), inset: true },
] as const;

const bevelSunken = [
  { offsetX: 1, offsetY: 1, blurRadius: 0, color: colorToken('border'), inset: true },
  { offsetX: -1, offsetY: -1, blurRadius: 0, color: colorToken('materialRim'), inset: true },
  { offsetX: 2, offsetY: 2, blurRadius: 0, color: colorToken('materialEdge'), inset: true },
  { offsetX: -2, offsetY: -2, blurRadius: 0, color: colorToken('borderSubtle'), inset: true },
] as const;

function ClassicTool({
  label,
  icon,
  onPress,
  showLabel = true,
}: {
  readonly label: string;
  readonly icon: KgxIconProps['icon'];
  readonly onPress?: () => void;
  readonly showLabel?: boolean;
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
          direction: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(2),
          height: px(38),
          minWidth: px(showLabel ? 46 : 26),
          padding: insets(2, 6),
          flexShrink: 0,
        },
        corners: corners(0),
        material: new SolidMaterial(transparentColor),
        opacity: onPress ? 1 : 0.45,
        states: {
          hover: { shadows: bevelRaised.slice(0, 2) },
          pressed: {
            shadows: bevelSunken.slice(0, 2),
            transform: { translateX: 1, translateY: 1 },
          },
        },
      }}
    >
      <KgxIcon icon={icon} size={16} color={colorToken('textPrimary')} />
      {showLabel && (
        <Text size={10} style={{ typography: { color: colorToken('textPrimary') } }}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

function ClassicDivider() {
  return (
    <Box
      ariaHidden
      style={{
        layout: { width: px(2), height: px(30), flexShrink: 0, margin: insets(0, 3) },
        border: {
          width: 0,
          style: 'solid',
          color: colorToken('border'),
          sides: {
            left: { width: 1, color: colorToken('border') },
            right: { width: 1, color: colorToken('materialRim') },
          },
        },
      }}
    />
  );
}

/** Windows 95 / 98 / 2000 authentic Explorer layout. */
export function ClassicFileExplorer(props: RetroExplorerProps) {
  const [viewsOpen, setViewsOpen] = React.useState(false);
  const commands = props.rawMenu ?? [];
  const cut = runMenuCommand(commands, 'cut');
  const copy = runMenuCommand(commands, 'copy');
  const paste = runMenuCommand(commands, 'paste');
  const remove = runMenuCommand(commands, 'trash');
  const refresh = runMenuCommand(commands, 'refresh');
  const menus = buildStandardMenus(props, false);
  const address = buildWindowsPath(props.path);

  const chrome = (
    <Stack
      gapPx={0}
      style={{
        layout: { width: pct(100), flexGrow: 1, minHeight: px(0) },
        material: new SolidMaterial(colorToken('surface')),
      }}
    >
      <ExplorerMenuBar
        menus={menus}
        style={{
          material: new SolidMaterial(colorToken('surface')),
          border: {
            width: 0,
            style: 'solid',
            color: colorToken('border'),
            sides: { bottom: { width: 1, color: colorToken('border') } },
          },
        }}
      />
      <Row
        role="toolbar"
        ariaLabel="File toolbar"
        align="center"
        gapPx={1}
        style={{
          layout: { height: px(44), flexShrink: 0, padding: insets(2, 4) },
          material: new SolidMaterial(colorToken('surface')),
          border: {
            width: 0,
            style: 'solid',
            color: colorToken('border'),
            sides: {
              top: { width: 1, color: colorToken('materialRim') },
              bottom: { width: 1, color: colorToken('border') },
            },
          },
        }}
      >
        <ClassicTool label="Back" icon="arrow-left" onPress={props.onBack} />
        <ClassicTool label="Forward" icon="arrow-right" onPress={props.onForward} />
        <ClassicTool label="Up" icon="arrow-up" onPress={props.onUp} />
        <ClassicDivider />
        <ClassicTool label="Cut" icon="layers" onPress={cut} />
        <ClassicTool label="Copy" icon="copy" onPress={copy} />
        <ClassicTool label="Paste" icon="clipboard" onPress={paste} />
        <ClassicTool label="Delete" icon="trash" onPress={remove} />
        <ClassicDivider />
        <ActionMenu
          open={viewsOpen}
          onOpenChange={setViewsOpen}
          aria-label="Views"
          items={viewModeMenuEntries(props.mode, props.onModeChange)}
          trigger={
            <ClassicTool
              label="Views"
              icon="layout-grid"
              onPress={() => setViewsOpen(!viewsOpen)}
            />
          }
        />
        <ClassicTool label="Refresh" icon="refresh" onPress={refresh} />
      </Row>
      <Row
        align="center"
        gapPx={6}
        style={{
          layout: { height: px(28), flexShrink: 0, padding: insets(3, 6) },
          material: new SolidMaterial(colorToken('surface')),
          border: {
            width: 0,
            style: 'solid',
            color: colorToken('border'),
            sides: {
              top: { width: 1, color: colorToken('materialRim') },
              bottom: { width: 1, color: colorToken('border') },
            },
          },
        }}
      >
        <Text size={11} style={{ typography: { color: colorToken('textPrimary') } }}>
          Address
        </Text>
        <Row
          align="center"
          gapPx={5}
          style={{
            layout: { height: px(21), flexGrow: 1, minWidth: px(0), padding: insets(0, 4) },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            corners: corners(0),
            shadows: bevelSunken,
          }}
        >
          <FileIcon item={props.current} size={13} />
          <Text
            size={11}
            style={{
              layout: { flexGrow: 1, minWidth: px(0) },
              typography: { truncate: true, color: colorToken('textPrimary') },
            }}
          >
            {address}
          </Text>
        </Row>
        <Row
          align="center"
          gapPx={4}
          style={{
            layout: { width: px(150), height: px(21), padding: insets(0, 4), flexShrink: 0 },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            corners: corners(0),
            shadows: bevelSunken,
          }}
        >
          <KgxIcon name="search" size={11} color={colorToken('textPrimary')} />
          <TextInput
            ariaLabel="Search files"
            value={props.search}
            onChange={props.onSearchChange}
            placeholder="Find…"
            style={{
              layout: { width: px(0), flexGrow: 1, height: px(17), padding: insets(0) },
              typography: { size: 11, color: colorToken('textPrimary') },
              material: new SolidMaterial(transparentColor),
              border: { width: 0, style: 'none', color: transparentColor },
            }}
          />
        </Row>
      </Row>
      <Row
        align="stretch"
        gapPx={4}
        style={{
          layout: { flexGrow: 1, minHeight: px(0), padding: insets(4) },
          material: new SolidMaterial(colorToken('surface')),
        }}
      >
        {props.locations && (
          <Stack
            gapPx={2}
            style={{
              layout: { width: px(props.sidebarWidth ?? 176), minHeight: px(0), flexShrink: 0 },
            }}
          >
            <Row
              align="center"
              style={{
                layout: { height: px(20), padding: insets(0, 6), flexShrink: 0 },
                material: new SolidMaterial(colorToken('surface')),
                shadows: bevelRaised,
              }}
            >
              <Text size={11} style={{ typography: { color: colorToken('textPrimary') } }}>
                All Folders
              </Text>
            </Row>
            <Box
              style={{
                layout: { flexGrow: 1, minHeight: px(0), overflow: 'hidden', padding: insets(2) },
                material: new SolidMaterial(colorToken('surfaceSecondary')),
                shadows: bevelSunken,
              }}
            >
              <ExplorerTreePane
                sections={props.locations}
                currentId={props.current.id}
                onNavigate={props.onNavigate}
                width={(props.sidebarWidth ?? 176) - 4}
                square
                style={{ material: new SolidMaterial(colorToken('surfaceSecondary')) }}
              />
            </Box>
          </Stack>
        )}
        <Stack
          gapPx={0}
          style={{
            layout: {
              flexGrow: 1,
              minWidth: px(0),
              minHeight: px(0),
              overflow: 'hidden',
              padding: insets(2),
            },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            shadows: bevelSunken,
          }}
        >
          {props.banner?.(props.current)}
          {props.viewContent}
        </Stack>
      </Row>
      <Row
        ariaLabel="Path"
        align="center"
        gapPx={3}
        style={{
          layout: { height: px(22), flexShrink: 0, padding: insets(2, 4) },
          material: new SolidMaterial(colorToken('surface')),
        }}
      >
        <Row
          align="center"
          style={{
            layout: { height: px(18), flexGrow: 1, minWidth: px(0), padding: insets(0, 6) },
            shadows: bevelSunken.slice(0, 2),
          }}
        >
          <Text size={11} style={{ typography: { truncate: true } }}>
            {formatExplorerStatus(props.items, props.selected)}
          </Text>
        </Row>
        <Row
          align="center"
          gapPx={4}
          style={{
            layout: { height: px(18), width: px(124), flexShrink: 0, padding: insets(0, 6) },
            shadows: bevelSunken.slice(0, 2),
          }}
        >
          <KgxIcon name="laptop" size={11} color={colorToken('textPrimary')} />
          <Text size={11} style={{ typography: { truncate: true } }}>
            My Computer
          </Text>
        </Row>
      </Row>
    </Stack>
  );

  return (
    <Window
      height={props.height}
      controls={props.windowControls}
      icon={<FileIcon item={props.current} size={14} />}
      title={`Exploring - ${props.current.name}`}
      style={props.style}
    >
      {chrome}
    </Window>
  );
}
