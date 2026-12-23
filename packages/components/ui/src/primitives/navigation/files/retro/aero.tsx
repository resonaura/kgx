/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
} from '@kgx/ir';
import { Window } from '../../window.js';
import { Box, Pressable, Row, Stack, Text, TextInput } from '../../../elements.js';
import { KgxIcon, type KgxIconProps } from '../../../icons/lucide.js';
import { ActionMenu } from '../../../kit/menu.js';
import { FileIcon, FilePreview } from '../preview.js';
import { fileKind, formatDate, formatSize } from '../model.js';
import {
  ExplorerBreadcrumbs,
  ExplorerTreePane,
  formatExplorerStatus,
  runMenuCommand,
  viewModeMenuEntries,
  type RetroExplorerProps,
} from './shared.js';

function AeroNavOrb({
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
          width: px(26),
          height: px(26),
          padding: insets(0),
          flexShrink: 0,
        },
        corners: corners(13, 'round'),
        material: new GradientMaterial(
          [
            { offset: 0, color: rgba(124, 184, 240, 0.92) },
            { offset: 0.48, color: rgba(34, 118, 206, 0.95) },
            { offset: 0.52, color: rgba(16, 90, 174, 0.95) },
            { offset: 1, color: rgba(68, 152, 224, 0.92) },
          ],
          180,
        ),
        border: { width: 1, style: 'solid', color: rgba(18, 66, 128, 0.85) },
        shadows: [
          {
            offsetX: 0,
            offsetY: 1,
            blurRadius: 0,
            color: rgba(255, 255, 255, 0.55),
            inset: true,
          },
        ],
        opacity: onPress ? 1 : 0.42,
      }}
    >
      <KgxIcon icon={icon} size={14} color={rgba(255, 255, 255)} />
    </Pressable>
  );
}

function AeroCommandButton({
  label,
  icon,
  chevron,
  active,
  onPress,
}: {
  readonly label: string;
  readonly icon?: KgxIconProps['icon'];
  readonly chevron?: boolean;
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
          direction: 'row',
          alignItems: 'center',
          gap: px(4),
          height: px(24),
          padding: insets(0, 8),
          flexShrink: 0,
        },
        corners: corners(2),
        material: new SolidMaterial(active ? colorToken('selectionHighlight') : transparentColor),
        border: {
          width: 1,
          style: 'solid',
          color: active ? rgba(125, 162, 206, 0.85) : transparentColor,
        },
        opacity: onPress ? 1 : 0.45,
        states: {
          hover: {
            material: new GradientMaterial(
              [
                { offset: 0, color: rgba(235, 244, 253, 0.9) },
                { offset: 1, color: rgba(207, 230, 252, 0.9) },
              ],
              180,
            ),
            border: { width: 1, style: 'solid', color: rgba(125, 162, 206, 0.85) },
          },
        },
      }}
    >
      {icon && <KgxIcon icon={icon} size={13} color={colorToken('accent')} />}
      <Text size={11.5}>{label}</Text>
      {chevron && <KgxIcon name="chevron-down" size={10} color={colorToken('textSecondary')} />}
    </Pressable>
  );
}

/** Windows Vista & 7 Aero Glass authentic Explorer with breadcrumb bar, command bar, and details pane. */
export function AeroFileExplorer(props: RetroExplorerProps) {
  const [organizeOpen, setOrganizeOpen] = React.useState(false);
  const [viewsOpen, setViewsOpen] = React.useState(false);
  const [showPreview, setShowPreview] = React.useState(false);

  const commands = props.rawMenu ?? [];
  const refresh = runMenuCommand(commands, 'refresh');
  const newFolder = runMenuCommand(commands, 'new folder');
  const remove = runMenuCommand(commands, 'trash');
  const focused = props.selected ?? props.current;

  const headerBar = (
    <Row
      role="toolbar"
      ariaLabel="File toolbar"
      align="center"
      gapPx={8}
      style={{
        layout: { height: px(40), flexShrink: 0, padding: insets(0, 8) },
        material: new GradientMaterial(
          [
            { offset: 0, color: rgba(255, 255, 255, 0.25) },
            { offset: 1, color: rgba(255, 255, 255, 0.08) },
          ],
          180,
        ),
      }}
    >
      <Row align="center" gapPx={3} style={{ layout: { flexShrink: 0 } }}>
        <AeroNavOrb label="Back" icon="arrow-left" onPress={props.onBack} />
        <AeroNavOrb label="Forward" icon="arrow-right" onPress={props.onForward} />
      </Row>
      <Row
        align="center"
        gapPx={4}
        style={{
          layout: {
            height: px(25),
            flexGrow: 1,
            minWidth: px(0),
            padding: insets(0, 4, 0, 6),
          },
          corners: corners(2),
          material: new SolidMaterial(colorToken('card', 0.94)),
          border: { width: 1, style: 'solid', color: colorToken('controlBorderActive') },
        }}
      >
        <ExplorerBreadcrumbs
          path={props.path}
          onNavigate={props.onNavigate}
          hoverColor={rgba(207, 230, 252, 0.8)}
        />
        <Pressable
          ariaLabel="Refresh"
          title="Refresh"
          disabled={!refresh}
          onActivate={refresh}
          style={{
            layout: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(20),
              height: px(19),
              padding: insets(0),
              flexShrink: 0,
            },
            corners: corners(2),
            material: new SolidMaterial(transparentColor),
            states: { hover: { material: new SolidMaterial(rgba(207, 230, 252, 0.8)) } },
          }}
        >
          <KgxIcon name="refresh" size={11} color={colorToken('textSecondary')} />
        </Pressable>
      </Row>
      <Row
        align="center"
        gapPx={5}
        style={{
          layout: { width: px(188), height: px(25), padding: insets(0, 7), flexShrink: 0 },
          corners: corners(2),
          material: new SolidMaterial(colorToken('card', 0.94)),
          border: { width: 1, style: 'solid', color: colorToken('controlBorderActive') },
        }}
      >
        <TextInput
          ariaLabel="Search files"
          value={props.search}
          onChange={props.onSearchChange}
          placeholder={`Search ${props.current.name}`}
          style={{
            layout: { width: px(0), flexGrow: 1, height: px(19), padding: insets(0) },
            typography: { size: 11.5, color: colorToken('textPrimary') },
            material: new SolidMaterial(transparentColor),
            border: { width: 0, style: 'none', color: transparentColor },
          }}
        />
        <KgxIcon name="search" size={12} color={colorToken('textSecondary')} />
      </Row>
    </Row>
  );

  return (
    <Window
      height={props.height}
      controls={props.windowControls}
      icon={<FileIcon item={props.current} size={15} />}
      title={props.current.name}
      toolbar={headerBar}
      style={props.style}
    >
      <Stack gapPx={0} style={{ layout: { width: pct(100), flexGrow: 1, minHeight: px(0) } }}>
        <Row
          align="center"
          justify="between"
          gapPx={4}
          style={{
            layout: { height: px(32), flexShrink: 0, padding: insets(0, 8) },
            material: new GradientMaterial(
              [
                { offset: 0, color: colorToken('materialTop') },
                { offset: 0.48, color: colorToken('surfaceSecondary') },
                { offset: 1, color: colorToken('materialBottom') },
              ],
              180,
            ),
            border: {
              width: 0,
              style: 'solid',
              color: colorToken('borderSubtle'),
              sides: {
                top: { width: 1, color: colorToken('borderSubtle') },
                bottom: { width: 1, color: colorToken('borderSubtle') },
              },
            },
          }}
        >
          <Row align="center" gapPx={2}>
            <ActionMenu
              open={organizeOpen}
              onOpenChange={setOrganizeOpen}
              aria-label="Organize"
              items={commands.length ? commands : [{ label: 'Refresh', disabled: true }]}
              trigger={
                <AeroCommandButton
                  label="Organize"
                  chevron
                  onPress={() => setOrganizeOpen(!organizeOpen)}
                />
              }
            />
            {newFolder && <AeroCommandButton label="New folder" icon="plus" onPress={newFolder} />}
            {props.onShare && props.selected && (
              <AeroCommandButton
                label="Share"
                icon="share"
                onPress={() => props.onShare?.(props.selected!)}
              />
            )}
            {props.onTag && props.selected && (
              <AeroCommandButton
                label="Tags"
                icon="tags"
                onPress={() => props.onTag?.(props.selected!)}
              />
            )}
            {remove && props.selected && (
              <AeroCommandButton label="Delete" icon="trash" onPress={remove} />
            )}
          </Row>
          <Row align="center" gapPx={2}>
            <ActionMenu
              open={viewsOpen}
              onOpenChange={setViewsOpen}
              aria-label="Views"
              items={viewModeMenuEntries(props.mode, props.onModeChange, {
                icons: 'Large icons',
                list: 'Details',
                columns: 'Columns',
                gallery: 'Preview gallery',
              })}
              trigger={
                <AeroCommandButton
                  label="Views"
                  icon="layout-grid"
                  chevron
                  onPress={() => setViewsOpen(!viewsOpen)}
                />
              }
            />
            <AeroCommandButton
              label="Preview pane"
              icon="eye"
              active={showPreview}
              onPress={() => setShowPreview(!showPreview)}
            />
          </Row>
        </Row>
        <Row align="stretch" gapPx={0} style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
          {props.locations && (
            <ExplorerTreePane
              sections={props.locations}
              currentId={props.current.id}
              onNavigate={props.onNavigate}
              width={props.sidebarWidth ?? 192}
              style={{
                material: new SolidMaterial(colorToken('surface')),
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
                layout: { width: px(210), flexShrink: 0, minHeight: px(0) },
                material: new SolidMaterial(colorToken('surfaceSecondary', 0.4)),
                border: {
                  width: 0,
                  style: 'solid',
                  color: colorToken('borderSubtle'),
                  sides: { left: { width: 1, color: colorToken('borderSubtle') } },
                },
                transitionMs: 180,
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
          gapPx={14}
          style={{
            layout: { height: px(54), flexShrink: 0, padding: insets(0, 14) },
            material: new GradientMaterial(
              [
                { offset: 0, color: colorToken('materialTop') },
                { offset: 1, color: colorToken('materialBottom') },
              ],
              180,
            ),
            border: {
              width: 0,
              style: 'solid',
              color: colorToken('borderSubtle'),
              sides: { top: { width: 1, color: colorToken('borderSubtle') } },
            },
          }}
        >
          <FileIcon item={focused} size={38} />
          <Stack gapPx={2} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
            <Text size={12.5} weight={600} style={{ typography: { truncate: true } }}>
              {focused.name}
            </Text>
            <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
              {`${fileKind(focused)} · ${formatExplorerStatus(props.items, props.selected)}`}
            </Text>
          </Stack>
          <Stack gapPx={2} style={{ layout: { flexShrink: 0 } }}>
            {focused.modified !== undefined && (
              <Text size={11} tone="secondary">
                {`Date modified: ${formatDate(focused.modified)}`}
              </Text>
            )}
            {focused.size !== undefined && (
              <Text size={11} tone="secondary">
                {`Size: ${formatSize(focused.size)}`}
              </Text>
            )}
          </Stack>
        </Row>
      </Stack>
    </Window>
  );
}
