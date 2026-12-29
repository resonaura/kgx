/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Button, Row, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import type { ProgramWindow } from '../../host.js';
import { ViewerInspector } from '../../viewer/inspect/inspector.js';
import { MarkupStrip } from '../../viewer/markup/strip.js';
import type { LibraryPhoto } from '../library/types.js';
import type { PhotosSession } from '../session.js';
import { LargePhoto } from '../view/large.js';
import { photoName } from '../view/names.js';

/** Where a photo is worked on. */
export function EditRoom({
  session,
  photo,
  buttons,
}: {
  readonly session: PhotosSession;
  readonly photo: LibraryPhoto;
  readonly window: ProgramWindow;
  readonly buttons: React.ReactNode;
}): React.ReactElement {
  const t = useTranslation();
  const { desk } = session;
  const state = React.useSyncExternalStore(desk.view.subscribe, desk.view.state, desk.view.state);
  return (
    <Box
      style={{
        layout: { display: 'flex', direction: 'column', width: pct(100), height: pct(100) },
        material: new SolidMaterial(colorToken('surface')),
      }}
    >
      <Row
        align="center"
        gapPx={8}
        style={{
          layout: { height: px(52), padding: insets(0, 12), flexShrink: 0 },
          border: { width: 0, style: 'solid', color: transparentColor },
        }}
      >
        {buttons}
        <Text size={14} weight={700} style={{ layout: { flexGrow: 1 } }}>
          {photoName(photo)}
        </Text>
        <Button size="sm" onClick={() => session.finish(false)}>
          {t('Cancel')}
        </Button>
        <Button size="sm" variant="primary" onClick={() => session.finish(true)}>
          {t('Done')}
        </Button>
      </Row>
      {state.markupOpen && <MarkupStrip session={desk} state={state} />}
      <Row align="stretch" gapPx={0} style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
        <LargePhoto session={session} photos={[]} photo={photo} film={false} />
        <ViewerInspector session={desk} state={state} />
      </Row>
    </Box>
  );
}
