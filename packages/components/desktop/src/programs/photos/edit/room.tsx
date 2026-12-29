/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  ActionMenu,
  Box,
  Button,
  KgxUiThemeScope,
  Row,
  ScrollView,
  SegmentedControl,
  Text,
} from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import type { ProgramWindow } from '../../host.js';
import { MarkupStrip } from '../../viewer/markup/strip.js';
import { ViewerPill, ViewerTool } from '../../viewer/tool.js';
import { PHOTO_ICONS } from '../icons.js';
import type { LibraryPhoto } from '../library/types.js';
import type { PhotosSession } from '../session.js';
import { Glass } from '../view/glass.js';
import { LargePhoto } from '../view/large.js';
import { AdjustPanel } from './adjust.js';
import { CropPanel } from './crop.js';
import { FiltersPanel } from './filters.js';
import { brushOf, type InHand, type Tool } from './tools.js';

type Tab = 'adjust' | 'filters' | 'crop';
const PANEL = 268;

/** Where a photo is worked on. It is dark, so that nothing around the photo shines into it. */
export function EditRoom(props: {
  readonly session: PhotosSession;
  readonly photo: LibraryPhoto;
  readonly window: ProgramWindow;
  readonly buttons: React.ReactNode;
}): React.ReactElement {
  return (
    <KgxUiThemeScope mode="dark">
      <Room {...props} />
    </KgxUiThemeScope>
  );
}

function Room({
  session,
  photo,
  window,
  buttons,
}: {
  readonly session: PhotosSession;
  readonly photo: LibraryPhoto;
  readonly window: ProgramWindow;
  readonly buttons: React.ReactNode;
}) {
  const t = useTranslation();
  const { desk } = session;
  const state = React.useSyncExternalStore(desk.view.subscribe, desk.view.state, desk.view.state);
  const { copied } = React.useSyncExternalStore(
    session.state.subscribe,
    session.state.state,
    session.state.state,
  );
  const [tab, setTab] = React.useState<Tab>('adjust');
  const [tool, take] = React.useState<Tool | null>(null);
  const [size, resize] = React.useState(36);
  const [hue, choose] = React.useState(0);
  const [menu, setMenu] = React.useState(false);
  const hand: InHand = { tool, take, size, resize, hue, choose };
  const brush = brushOf(desk, hand);

  const show = (next: Tab): void => {
    desk.keepCrop();
    if (next === 'crop') desk.frame();
    else desk.set({ markupOpen: false });
    take(null);
    setTab(next);
  };
  const mark = (): void => {
    const { markupOpen } = desk.state();
    desk.keepCrop();
    take(null);
    if (tab === 'crop') setTab('adjust');
    desk.set({ markupOpen: !markupOpen, selectedMarkupId: null });
  };
  const wide = window.width >= 760;
  return (
    <Box
      dataKind="photos-edit"
      style={{
        layout: { display: 'flex', direction: 'column', width: pct(100), height: pct(100) },
        material: new SolidMaterial(colorToken('surfaceElevated')),
      }}
    >
      <Row
        align="center"
        gapPx={8}
        style={{ layout: { height: px(52), padding: insets(0, 12), flexShrink: 0 } }}
      >
        <Row align="center" gapPx={8} style={{ layout: { flexGrow: 1, width: px(0) } }}>
          {buttons}
          <Button size="sm" disabled={!desk.isChanged()} onClick={() => desk.revert()}>
            {wide ? t('Revert to Original') : t('Revert')}
          </Button>
        </Row>
        <SegmentedControl<Tab>
          purpose="tabs"
          aria-label={t('What to Edit')}
          value={tab}
          onChange={show}
          items={[
            { value: 'adjust', label: t('Adjust') },
            { value: 'filters', label: t('Filters') },
            { value: 'crop', label: t('Crop') },
          ]}
        />
        <Row
          align="center"
          justify="end"
          gapPx={8}
          style={{ layout: { flexGrow: 1, width: px(0) } }}
        >
          <ViewerPill>
            <ViewerTool
              label={t('Auto Enhance')}
              icon={PHOTO_ICONS.wand}
              onPress={() => desk.autoEnhance()}
            />
            <ViewerTool
              label={t('Compare with the Original')}
              icon={PHOTO_ICONS.compare}
              on={state.original}
              onPress={() => desk.set({ original: !state.original })}
            />
            <ViewerTool label={t('Markup')} icon="pencil" on={state.markupOpen} onPress={mark} />
            <ActionMenu
              open={menu}
              onOpenChange={setMenu}
              aria-label={t('More')}
              items={[
                {
                  label: t('Copy Edits'),
                  disabled: !desk.isChanged(),
                  onSelect: () => session.set({ copied: desk.state().photoEdit }),
                },
                {
                  label: t('Paste Edits'),
                  disabled: !copied,
                  onSelect: () => copied && desk.paste(copied),
                },
              ]}
              trigger={
                <ViewerTool
                  label={t('More')}
                  icon="more-horizontal"
                  on={menu}
                  onPress={() => setMenu(!menu)}
                />
              }
            />
          </ViewerPill>
          <Button size="sm" onClick={() => session.finish(false)}>
            {t('Cancel')}
          </Button>
          <Button size="sm" variant="primary" onClick={() => session.finish(true)}>
            {t('Done')}
          </Button>
        </Row>
      </Row>
      {state.markupOpen && <MarkupStrip session={desk} state={state} />}
      <Row align="stretch" gapPx={0} style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
        <Box
          style={{
            layout: {
              position: 'relative',
              display: 'flex',
              flexGrow: 1,
              minWidth: px(0),
              minHeight: px(0),
            },
          }}
        >
          <LargePhoto
            session={session}
            photos={[]}
            photo={photo}
            film={false}
            {...(brush ? { brush } : {})}
          />
          {state.original && (
            <Row
              justify="center"
              style={{
                layout: {
                  position: 'absolute',
                  inset: { left: px(0), right: px(0), bottom: px(16) },
                },
                pointerEvents: 'none',
              }}
            >
              <Glass style={{ layout: { padding: insets(5, 12) } }}>
                <Text size={12} weight={600}>
                  {t('Original')}
                </Text>
              </Glass>
            </Row>
          )}
        </Box>
        {!state.markupOpen && (
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'column',
                width: px(PANEL),
                minHeight: px(0),
                flexShrink: 0,
              },
              border: {
                width: 0,
                style: 'solid',
                color: transparentColor,
                sides: { left: { width: 0.5, color: colorToken('separator') } },
              },
            }}
          >
            <ScrollView
              shadowSizePx={0}
              style={{ layout: { width: pct(100), flexGrow: 1, minHeight: px(0) } }}
            >
              <Box style={{ layout: { padding: insets(14, 16, 24, 16) } }}>
                {tab === 'adjust' ? (
                  <AdjustPanel desk={desk} state={state} hand={hand} />
                ) : tab === 'filters' ? (
                  <FiltersPanel desk={desk} state={state} />
                ) : (
                  <CropPanel desk={desk} state={state} />
                )}
              </Box>
            </ScrollView>
          </Box>
        )}
      </Row>
    </Box>
  );
}
