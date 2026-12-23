/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Window } from '../../window.js';
import { Box, Pressable, Row, Stack, Text, TextInput } from '../../../elements.js';
import { KgxIcon, type KgxIconProps } from '../../../icons/lucide.js';
import { FileIcon, FilePreview } from '../preview.js';
import {
  ExplorerBreadcrumbs,
  ExplorerTreePane,
  formatExplorerStatus,
  runMenuCommand,
  type RetroExplorerProps,
} from './shared.js';

type RibbonTab = 'home' | 'share' | 'view';

function MetroTileButton({
  label,
  icon,
  active,
  onPress,
}: {
  readonly label: string;
  readonly icon: KgxIconProps['icon'];
  readonly active?: boolean;
  readonly onPress?: () => void;
}) {
  return (
    <Pressable
      ariaLabel={label}
      ariaPressed={active}
      disabled={!onPress}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(3),
          minWidth: px(54),
          height: px(46),
          padding: insets(2, 8),
          flexShrink: 0,
        },
        corners: corners(0),
        material: new SolidMaterial(active ? colorToken('accent') : transparentColor),
        opacity: onPress ? 1 : 0.4,
        states: {
          hover: {
            material: new SolidMaterial(
              active ? colorToken('accentHover') : colorToken('surfaceHover'),
            ),
          },
        },
      }}
    >
      <KgxIcon
        icon={icon}
        size={17}
        color={active ? colorToken('accentForeground') : colorToken('textPrimary')}
      />
      <Text
        size={10.5}
        style={{
          typography: {
            color: active ? colorToken('accentForeground') : colorToken('textPrimary'),
          },
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function MetroNavButton({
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
          width: px(24),
          height: px(24),
          padding: insets(0),
          flexShrink: 0,
        },
        corners: corners(0),
        material: new SolidMaterial(transparentColor),
        opacity: onPress ? 1 : 0.35,
        states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
      }}
    >
      <KgxIcon icon={icon} size={14} color={colorToken('textPrimary')} />
    </Pressable>
  );
}

/** Windows 8 Metro flat sharp Explorer with Ribbon tabs (File | Home | Share | View). */
export function MetroFileExplorer(props: RetroExplorerProps) {
  const [tab, setTab] = React.useState<RibbonTab>('home');
  const [showSidebar, setShowSidebar] = React.useState(true);
  const [showPreview, setShowPreview] = React.useState(false);

  const commands = props.rawMenu ?? [];
  const refresh = runMenuCommand(commands, 'refresh');
  const focused = props.selected ?? props.current;

  return (
    <Window
      height={props.height}
      controls={props.windowControls}
      icon={<FileIcon item={props.current} size={14} />}
      title={props.current.name}
      style={props.style}
    >
      <Stack gapPx={0} style={{ layout: { width: pct(100), flexGrow: 1, minHeight: px(0) } }}>
        <Row
          role="tablist"
          ariaLabel="Ribbon tabs"
          align="stretch"
          gapPx={0}
          style={{
            layout: { height: px(26), flexShrink: 0 },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            border: {
              width: 0,
              style: 'solid',
              color: colorToken('borderSubtle'),
              sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
            },
          }}
        >
          <Pressable
            ariaLabel="File"
            onActivate={() => setTab('home')}
            style={{
              layout: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: insets(0, 14),
                flexShrink: 0,
              },
              corners: corners(0),
              material: new SolidMaterial(colorToken('accent')),
            }}
          >
            <Text
              size={11.5}
              weight={600}
              style={{ typography: { color: colorToken('accentForeground') } }}
            >
              File
            </Text>
          </Pressable>
          {(['home', 'share', 'view'] as const).map((id) => {
            const active = tab === id;
            const label = id === 'home' ? 'Home' : id === 'share' ? 'Share' : 'View';
            return (
              <Pressable
                key={id}
                role="tab"
                ariaLabel={label}
                ariaSelected={active}
                onActivate={() => setTab(id)}
                style={{
                  layout: {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: insets(0, 14),
                    flexShrink: 0,
                  },
                  corners: corners(0),
                  material: new SolidMaterial(active ? colorToken('surface') : transparentColor),
                  border: active
                    ? {
                        width: 0,
                        style: 'solid',
                        color: colorToken('accent'),
                        sides: { bottom: { width: 2, color: colorToken('accent') } },
                      }
                    : { width: 0, style: 'none', color: transparentColor },
                }}
              >
                <Text
                  size={11.5}
                  weight={active ? 600 : 400}
                  style={{
                    typography: {
                      color: active ? colorToken('accent') : colorToken('textPrimary'),
                    },
                  }}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </Row>
        <Row
          role="toolbar"
          ariaLabel="File toolbar"
          align="center"
          gapPx={4}
          style={{
            layout: { height: px(54), flexShrink: 0, padding: insets(4, 8) },
            material: new SolidMaterial(colorToken('surface')),
            border: {
              width: 0,
              style: 'solid',
              color: colorToken('borderSubtle'),
              sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
            },
            transitionMs: 140,
          }}
        >
          {tab === 'home' ? (
            <>
              <MetroTileButton
                label="Copy"
                icon="copy"
                onPress={runMenuCommand(commands, 'copy')}
              />
              <MetroTileButton
                label="Paste"
                icon="clipboard"
                onPress={runMenuCommand(commands, 'paste')}
              />
              <MetroTileButton
                label="Cut"
                icon="layers"
                onPress={runMenuCommand(commands, 'cut')}
              />
              <Box
                ariaHidden
                style={{
                  layout: { width: px(1), height: px(36), flexShrink: 0, margin: insets(0, 4) },
                  material: new SolidMaterial(colorToken('borderSubtle')),
                }}
              />
              <MetroTileButton
                label="New folder"
                icon="plus"
                onPress={runMenuCommand(commands, 'new folder')}
              />
              <MetroTileButton
                label="Rename"
                icon="pencil"
                onPress={runMenuCommand(commands, 'rename')}
              />
              <MetroTileButton
                label="Delete"
                icon="trash"
                onPress={runMenuCommand(commands, 'trash')}
              />
              <MetroTileButton label="Refresh" icon="refresh" onPress={refresh} />
            </>
          ) : tab === 'share' ? (
            <>
              <MetroTileButton
                label="Share"
                icon="share"
                onPress={
                  props.onShare && props.selected
                    ? () => props.onShare?.(props.selected!)
                    : undefined
                }
              />
              <MetroTileButton
                label="Tags"
                icon="tags"
                onPress={
                  props.onTag && props.selected ? () => props.onTag?.(props.selected!) : undefined
                }
              />
              <MetroTileButton
                label="Properties"
                icon="info"
                onPress={runMenuCommand(commands, 'get info')}
              />
            </>
          ) : (
            <>
              <MetroTileButton
                label="Nav pane"
                icon="panel-left"
                active={showSidebar}
                onPress={() => setShowSidebar(!showSidebar)}
              />
              <MetroTileButton
                label="Preview"
                icon="eye"
                active={showPreview}
                onPress={() => setShowPreview(!showPreview)}
              />
              <Box
                ariaHidden
                style={{
                  layout: { width: px(1), height: px(36), flexShrink: 0, margin: insets(0, 4) },
                  material: new SolidMaterial(colorToken('borderSubtle')),
                }}
              />
              <MetroTileButton
                label="Icons"
                icon="layout-grid"
                active={props.mode === 'icons'}
                onPress={() => props.onModeChange('icons')}
              />
              <MetroTileButton
                label="Details"
                icon="list"
                active={props.mode === 'list'}
                onPress={() => props.onModeChange('list')}
              />
              <MetroTileButton
                label="Columns"
                icon="columns"
                active={props.mode === 'columns'}
                onPress={() => props.onModeChange('columns')}
              />
              <MetroTileButton
                label="Gallery"
                icon="gallery"
                active={props.mode === 'gallery'}
                onPress={() => props.onModeChange('gallery')}
              />
            </>
          )}
        </Row>
        <Row
          align="center"
          gapPx={6}
          style={{
            layout: { height: px(32), flexShrink: 0, padding: insets(3, 6) },
            material: new SolidMaterial(colorToken('surface')),
            border: {
              width: 0,
              style: 'solid',
              color: colorToken('borderSubtle'),
              sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
            },
          }}
        >
          <Row align="center" gapPx={1} style={{ layout: { flexShrink: 0 } }}>
            <MetroNavButton label="Back" icon="arrow-left" onPress={props.onBack} />
            <MetroNavButton label="Forward" icon="arrow-right" onPress={props.onForward} />
            <MetroNavButton label="Up" icon="arrow-up" onPress={props.onUp} />
          </Row>
          <Row
            align="center"
            gapPx={4}
            style={{
              layout: { height: px(24), flexGrow: 1, minWidth: px(0), padding: insets(0, 6) },
              material: new SolidMaterial(colorToken('surface')),
              border: { width: 1, style: 'solid', color: colorToken('border') },
            }}
          >
            <ExplorerBreadcrumbs path={props.path} onNavigate={props.onNavigate} />
            <MetroNavButton label="Refresh" icon="refresh" onPress={refresh} />
          </Row>
          <Row
            align="center"
            gapPx={5}
            style={{
              layout: { width: px(176), height: px(24), padding: insets(0, 6), flexShrink: 0 },
              material: new SolidMaterial(colorToken('surface')),
              border: { width: 1, style: 'solid', color: colorToken('border') },
            }}
          >
            <TextInput
              ariaLabel="Search files"
              value={props.search}
              onChange={props.onSearchChange}
              placeholder={`Search ${props.current.name}`}
              style={{
                layout: { width: px(0), flexGrow: 1, height: px(18), padding: insets(0) },
                typography: { size: 11.5, color: colorToken('textPrimary') },
                material: new SolidMaterial(transparentColor),
                border: { width: 0, style: 'none', color: transparentColor },
              }}
            />
            <KgxIcon name="search" size={12} color={colorToken('textSecondary')} />
          </Row>
        </Row>
        <Row align="stretch" gapPx={0} style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
          {props.locations && showSidebar && (
            <ExplorerTreePane
              sections={props.locations}
              currentId={props.current.id}
              onNavigate={props.onNavigate}
              width={props.sidebarWidth ?? 188}
              square
              style={{
                material: new SolidMaterial(colorToken('surfaceSecondary')),
                border: {
                  width: 0,
                  style: 'solid',
                  color: colorToken('borderSubtle'),
                  sides: { right: { width: 1, color: colorToken('borderSubtle') } },
                },
              }}
            />
          )}
          <Stack
            gapPx={0}
            style={{
              layout: { flexGrow: 1, minWidth: px(0), minHeight: px(0), overflow: 'hidden' },
              material: new SolidMaterial(colorToken('surface')),
            }}
          >
            {props.banner?.(props.current)}
            {props.viewContent}
          </Stack>
          {showPreview && (
            <Box
              style={{
                layout: { width: px(208), flexShrink: 0, minHeight: px(0) },
                material: new SolidMaterial(colorToken('surfaceSecondary')),
                border: {
                  width: 0,
                  style: 'solid',
                  color: colorToken('borderSubtle'),
                  sides: { left: { width: 1, color: colorToken('borderSubtle') } },
                },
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
            layout: { height: px(24), flexShrink: 0, padding: insets(0, 8) },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            border: {
              width: 0,
              style: 'solid',
              color: colorToken('borderSubtle'),
              sides: { top: { width: 1, color: colorToken('borderSubtle') } },
            },
          }}
        >
          <Text size={11} tone="secondary">
            {formatExplorerStatus(props.items, props.selected)}
          </Text>
          <Row align="center" gapPx={2}>
            <MetroNavButton
              label="Details"
              icon="list"
              onPress={() => props.onModeChange('list')}
            />
            <MetroNavButton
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
