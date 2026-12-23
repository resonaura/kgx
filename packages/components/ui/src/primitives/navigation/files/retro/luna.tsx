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
} from '@kgx/ir';
import { useKgxUi } from '../../../context.js';
import { Window } from '../../window.js';
import { Box, Pressable, Row, ScrollView, Stack, Text, TextInput } from '../../../elements.js';
import { KgxIcon } from '../../../icons/lucide.js';
import { ActionMenu } from '../../../kit/menu.js';
import { FileIcon } from '../preview.js';
import { fileKind, formatDate, formatSize } from '../model.js';
import { TaskCard, TaskLink, XpTool } from './luna-parts.js';
import {
  buildStandardMenus,
  buildWindowsPath,
  ExplorerMenuBar,
  ExplorerTreePane,
  formatExplorerStatus,
  readColorToken,
  runMenuCommand,
  viewModeMenuEntries,
  type RetroExplorerProps,
} from './shared.js';

/** Windows XP Luna authentic Explorer with gradient Task Pane. */
export function LunaFileExplorer(props: RetroExplorerProps) {
  const [foldersMode, setFoldersMode] = React.useState(false);
  const [showSearch, setShowSearch] = React.useState(false);
  const [viewsOpen, setViewsOpen] = React.useState(false);

  const { theme } = useKgxUi();
  const dark = theme.mode === 'dark';
  const paneTop = dark
    ? rgba(28, 46, 86)
    : readColorToken('desktop.taskPaneTop', rgba(123, 162, 231));
  const paneBottom = dark
    ? rgba(18, 28, 56)
    : readColorToken('desktop.taskPaneBottom', rgba(99, 117, 214));
  const cardBody = dark
    ? rgba(26, 36, 62)
    : readColorToken('desktop.taskCardBody', rgba(214, 223, 247));
  const cardHeader = dark
    ? rgba(42, 58, 98)
    : readColorToken('desktop.taskCardHeader', rgba(255, 255, 255));
  const cardInk = dark
    ? rgba(216, 228, 255)
    : readColorToken('desktop.taskCardInk', rgba(33, 93, 198));
  const cardText = dark ? rgba(235, 241, 255) : rgba(20, 22, 36);
  const cardMuted = dark ? rgba(190, 204, 232) : rgba(50, 56, 78);

  const commands = props.rawMenu ?? [];
  const menus = buildStandardMenus(props, true);
  const address = buildWindowsPath(props.path, 'My Computer\\');
  const otherPlaces = props.locations?.flatMap((section) => section.items).slice(0, 6) ?? [];

  const body = (
    <Stack gapPx={0} style={{ layout: { width: pct(100), flexGrow: 1, minHeight: px(0) } }}>
      <ExplorerMenuBar
        menus={menus}
        style={{
          material: new SolidMaterial(colorToken('surface')),
          border: {
            width: 0,
            style: 'solid',
            color: colorToken('borderSubtle'),
            sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
          },
        }}
      />
      <Row
        role="toolbar"
        ariaLabel="File toolbar"
        align="center"
        gapPx={4}
        style={{
          layout: { height: px(38), flexShrink: 0, padding: insets(0, 6) },
          material: new GradientMaterial(
            [
              { offset: 0, color: colorToken('materialTop') },
              { offset: 1, color: colorToken('surface') },
            ],
            180,
          ),
          border: {
            width: 0,
            style: 'solid',
            color: colorToken('borderSubtle'),
            sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
          },
        }}
      >
        <XpTool label="Back" icon="arrow-left" accent onPress={props.onBack} />
        <XpTool label="Forward" icon="arrow-right" accent onPress={props.onForward} />
        <XpTool label="Up" icon="arrow-up" onPress={props.onUp} />
        <Box
          ariaHidden
          style={{
            layout: { width: px(1), height: px(22), flexShrink: 0, margin: insets(0, 2) },
            material: new SolidMaterial(colorToken('borderSubtle')),
          }}
        />
        <XpTool
          label="Search"
          icon="search"
          active={showSearch || props.search.length > 0}
          onPress={() => setShowSearch(!showSearch)}
        />
        <XpTool
          label="Folders"
          icon="folder"
          active={foldersMode}
          onPress={() => setFoldersMode(!foldersMode)}
        />
        <Box
          ariaHidden
          style={{
            layout: { width: px(1), height: px(22), flexShrink: 0, margin: insets(0, 2) },
            material: new SolidMaterial(colorToken('borderSubtle')),
          }}
        />
        <ActionMenu
          open={viewsOpen}
          onOpenChange={setViewsOpen}
          aria-label="Views"
          items={viewModeMenuEntries(props.mode, props.onModeChange)}
          trigger={
            <XpTool label="Views" icon="layout-grid" onPress={() => setViewsOpen(!viewsOpen)} />
          }
        />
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
            color: colorToken('borderSubtle'),
            sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
          },
        }}
      >
        <Text size={11} tone="secondary">
          Address
        </Text>
        <Row
          align="center"
          gapPx={5}
          style={{
            layout: { height: px(21), flexGrow: 1, minWidth: px(0), padding: insets(0, 6) },
            material: new SolidMaterial(colorToken('surfaceElevated')),
            border: { width: 1, style: 'solid', color: colorToken('controlBorderActive') },
          }}
        >
          <FileIcon item={props.current} size={13} />
          <Text
            size={11}
            style={{ layout: { flexGrow: 1, minWidth: px(0) }, typography: { truncate: true } }}
          >
            {address}
          </Text>
        </Row>
        <Pressable
          ariaLabel="Go"
          onActivate={() => runMenuCommand(commands, 'refresh')?.()}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(3),
              height: px(21),
              padding: insets(0, 8),
              flexShrink: 0,
            },
            corners: corners(2),
            material: new SolidMaterial(rgba(62, 168, 52)),
            border: { width: 1, style: 'solid', color: rgba(34, 118, 28) },
          }}
        >
          <KgxIcon name="arrow-right" size={11} color={rgba(255, 255, 255)} />
          <Text size={11} weight={600} style={{ typography: { color: rgba(255, 255, 255) } }}>
            Go
          </Text>
        </Pressable>
      </Row>
      <Row align="stretch" gapPx={0} style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
        {props.locations && foldersMode ? (
          <ExplorerTreePane
            sections={props.locations}
            currentId={props.current.id}
            onNavigate={props.onNavigate}
            width={props.sidebarWidth ?? 196}
            style={{
              material: new SolidMaterial(colorToken('surfaceElevated')),
              border: {
                width: 0,
                style: 'solid',
                color: colorToken('borderSubtle'),
                sides: { right: { width: 1, color: colorToken('borderSubtle') } },
              },
            }}
          />
        ) : (
          <ScrollView
            ariaLabel="File tasks"
            shadowSizePx={0}
            style={{
              layout: {
                width: px(props.sidebarWidth ?? 198),
                flexShrink: 0,
                minHeight: px(0),
                padding: insets(10, 10),
              },
              material: new GradientMaterial(
                [
                  { offset: 0, color: paneTop },
                  { offset: 1, color: paneBottom },
                ],
                180,
              ),
            }}
          >
            <Stack gapPx={10}>
              {(showSearch || props.search.length > 0) && (
                <TaskCard title="Search" headerBg={cardHeader} bodyBg={cardBody} ink={cardInk}>
                  <TextInput
                    ariaLabel="Search files"
                    autoFocus={showSearch}
                    value={props.search}
                    onChange={props.onSearchChange}
                    placeholder="File or folder name"
                    style={{
                      layout: { height: px(22), padding: insets(0, 6) },
                      material: new SolidMaterial(rgba(255, 255, 255)),
                      border: {
                        width: 1,
                        style: 'solid',
                        color: colorToken('controlBorderActive'),
                      },
                      typography: { size: 11, color: rgba(20, 22, 36) },
                    }}
                  />
                </TaskCard>
              )}
              <TaskCard
                title="File and Folder Tasks"
                headerBg={cardHeader}
                bodyBg={cardBody}
                ink={cardInk}
              >
                <TaskLink
                  icon="plus"
                  label="Make a new folder"
                  ink={cardInk}
                  onPress={runMenuCommand(commands, 'new folder')}
                />
                <TaskLink
                  icon="pencil"
                  label="Rename this item"
                  ink={cardInk}
                  onPress={runMenuCommand(commands, 'rename')}
                />
                <TaskLink
                  icon="copy"
                  label="Copy this item"
                  ink={cardInk}
                  onPress={runMenuCommand(commands, 'copy')}
                />
                <TaskLink
                  icon="trash"
                  label="Move to Trash"
                  ink={cardInk}
                  onPress={runMenuCommand(commands, 'trash')}
                />
                <TaskLink
                  icon="refresh"
                  label="Refresh folder"
                  ink={cardInk}
                  onPress={runMenuCommand(commands, 'refresh')}
                />
              </TaskCard>
              {otherPlaces.length > 0 && (
                <TaskCard
                  title="Other Places"
                  headerBg={cardHeader}
                  bodyBg={cardBody}
                  ink={cardInk}
                >
                  {otherPlaces.map((place) => (
                    <TaskLink
                      key={place.id}
                      icon="folder"
                      label={place.label}
                      ink={cardInk}
                      onPress={() => props.onNavigate(place.id)}
                    />
                  ))}
                </TaskCard>
              )}
              <TaskCard title="Details" headerBg={cardHeader} bodyBg={cardBody} ink={cardInk}>
                <Text size={11} weight={700} style={{ typography: { color: cardText } }}>
                  {(props.selected ?? props.current).name}
                </Text>
                <Text size={10.5} style={{ typography: { color: cardMuted } }}>
                  {fileKind(props.selected ?? props.current)}
                </Text>
                {props.selected?.modified !== undefined && (
                  <Text size={10.5} style={{ typography: { color: cardMuted } }}>
                    {formatDate(props.selected.modified)}
                  </Text>
                )}
                {props.selected?.size !== undefined && (
                  <Text size={10.5} style={{ typography: { color: cardMuted } }}>
                    {`Size: ${formatSize(props.selected.size)}`}
                  </Text>
                )}
              </TaskCard>
            </Stack>
          </ScrollView>
        )}
        <Stack
          gapPx={0}
          style={{
            layout: { flexGrow: 1, minWidth: px(0), minHeight: px(0), overflow: 'hidden' },
            material: new SolidMaterial(colorToken('surfaceElevated')),
          }}
        >
          {props.banner?.(props.current)}
          {props.viewContent}
        </Stack>
      </Row>
      <Row
        ariaLabel="Path"
        align="center"
        justify="between"
        style={{
          layout: { height: px(22), flexShrink: 0, padding: insets(0, 10) },
          material: new SolidMaterial(colorToken('surface')),
          border: {
            width: 0,
            style: 'solid',
            color: colorToken('borderSubtle'),
            sides: { top: { width: 1, color: colorToken('borderSubtle') } },
          },
        }}
      >
        <Text size={11}>{formatExplorerStatus(props.items, props.selected)}</Text>
        <Text size={11} tone="secondary">
          My Computer
        </Text>
      </Row>
    </Stack>
  );

  return (
    <Window
      height={props.height}
      controls={props.windowControls}
      icon={<FileIcon item={props.current} size={15} />}
      title={props.current.name}
      style={props.style}
    >
      {body}
    </Window>
  );
}
