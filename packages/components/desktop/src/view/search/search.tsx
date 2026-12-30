/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { useTranslation } from '../../locale/i18n.js';
import { colorToken, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Spotlight, useKgxUi, useThemedPresence } from '@kgx/ui';
import type { HostKeyEvent } from '@kgx/host';
import { useWindowMaterial } from '../material.js';
import { SEARCH_CARET } from './caret.js';
import { Actions, Footer, FOOTER } from './actions.js';
import { listHeight, Results } from './list.js';
import { Preview } from './preview.js';
import { usePreview, useSearch } from './state.js';

const COMPACT = 420;
const NARROW = 640;
const WIDE = 780;
const TOP = 110;
/** The field, and the gap between it and what was found. */
const FIELD = 74;
const PADDING = 10;

/** Finds programs, files, notes and answers, and does what a person writes. */
export function Search({
  open = true,
  width,
  height,
}: {
  readonly open?: boolean;
  readonly width: number;
  readonly height: number;
}): React.ReactElement {
  const t = useTranslation();
  const { viewport } = useKgxUi();
  const vibrancy = useWindowMaterial('vibrancy');
  const { state, write, choose, run, close, setAction, step } = useSearch();
  const { query, hits, chosen, action, problem } = state;
  const preview = usePreview(chosen);
  const listId = React.useId();
  // Beside a short list there is still room for a preview.
  const room = Math.max(140, height - TOP - FIELD - FOOTER - PADDING * 2 - 90);
  const inside = Math.min(room, 430, Math.max(300, listHeight(hits)));
  const both = width >= 720;
  const hasResults = hits.length > 0;
  const compactWidth = Math.min(COMPACT, width - 32);
  const expandedWidth = Math.min(both ? WIDE : NARROW, width - 32);
  const { progress: expandProgress, profile: expandProfile } = useThemedPresence(
    hasResults,
    viewport.reducedMotion,
  );
  const expand = expandProfile?.mode === 'instant' ? (hasResults ? 1 : 0) : expandProgress;
  const whole = Math.round(compactWidth + (expandedWidth - compactWidth) * expand);

  const keys = (event: HostKeyEvent): void => {
    const { key } = event;
    const menu = key === 'Tab' || (key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey));
    if (key === 'ArrowDown') step(1);
    else if (key === 'ArrowUp') step(-1);
    else if (menu) {
      if (chosen && chosen.actions.length > 1) setAction(action === null ? 1 : null);
    } else if (key === 'Escape' && action !== null) {
      event.stopPropagation();
      setAction(null);
    } else return;
    event.preventDefault();
  };
  const enter = (): void => {
    if (chosen) run(chosen, chosen.actions[action ?? 0]);
  };

  return (
    <Box
      onBackdropPress={open ? close : undefined}
      style={{ layout: { position: 'absolute', inset: insets(0), zIndex: 7000 } }}
    >
      <Box
        // A press inside is not a press beside it.
        stopPropagation
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px((width - whole) / 2), top: px(TOP) },
            width: px(whole),
          },
        }}
      >
        <Spotlight
          autoFocus
          caret={SEARCH_CARET}
          aria-label={t('Search')}
          placeholder={t('Search')}
          style={{ layout: { width: pct(100), maxWidth: px(whole) } }}
          panelStyle={{ layout: { overflow: 'hidden' }, material: vibrancy }}
          value={query}
          onChange={write}
          onDismiss={() => (action === null ? close() : setAction(null))}
          onSubmit={enter}
          onKeyDown={keys}
        >
          {chosen && (
            <Box style={{ layout: { display: 'flex', direction: 'column' } }}>
              <Box style={{ layout: { display: 'flex', direction: 'row' } }}>
                <Box
                  style={{
                    layout: both
                      ? { width: pct(46), flexShrink: 0 }
                      : { flexGrow: 1, minWidth: px(0) },
                  }}
                >
                  {both || action === null ? (
                    <Results
                      id={listId}
                      hits={hits}
                      chosen={chosen}
                      height={inside}
                      onChoose={choose}
                      onRun={(hit) => run(hit)}
                    />
                  ) : (
                    <Actions
                      hit={chosen}
                      at={action}
                      height={inside}
                      onAt={setAction}
                      onRun={(one) => run(chosen, one)}
                    />
                  )}
                </Box>
                {both && (
                  <>
                    <Box
                      style={{
                        layout: {
                          width: px(1),
                          height: px(inside),
                          flexShrink: 0,
                          margin: insets(0, 6),
                        },
                        material: new SolidMaterial(colorToken('textPrimary', 0.1)),
                      }}
                    />
                    <Box style={{ layout: { flexGrow: 1, flexShrink: 1, minWidth: px(0) } }}>
                      {action === null ? (
                        <Preview key={chosen.id} hit={chosen} preview={preview} height={inside} />
                      ) : (
                        <Actions
                          hit={chosen}
                          at={action}
                          height={inside}
                          onAt={setAction}
                          onRun={(one) => run(chosen, one)}
                        />
                      )}
                    </Box>
                  </>
                )}
              </Box>
              <Footer
                hit={chosen}
                open={action !== null}
                action={chosen.actions[action ?? 0] ?? chosen.actions[0]}
                problem={problem}
                onRun={enter}
                onToggle={() => setAction(action === null ? 1 : null)}
              />
            </Box>
          )}
        </Spotlight>
      </Box>
    </Box>
  );
}
