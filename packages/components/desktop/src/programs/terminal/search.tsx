/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, px } from '@kgx/ir';
import { Row, SearchField, Text } from '@kgx/ui';
import type { Screen } from '@kgx/console';
import { Tool, Tools } from '../notes/view/parts.js';

const HOW = { caseSensitive: false, wholeWord: false, regex: false } as const;

/** Looks for a text in a tab, also in what has left the screen. */
export function SearchBar({
  screen,
  onClose,
}: {
  readonly screen: Screen;
  readonly onClose: () => void;
}): React.ReactElement {
  const [query, setQuery] = React.useState('');
  const [found, setFound] = React.useState({ count: 0, at: -1 });
  const look = (text: string): void => {
    setQuery(text);
    const { count } = screen.find(text, HOW);
    setFound({ count, at: count - 1 });
  };
  const step = (by: 1 | -1): void => setFound(({ count }) => ({ count, at: screen.step(by) }));
  React.useEffect(
    () => () => {
      screen.find('', HOW);
    },
    [screen],
  );
  return (
    <Row
      align="center"
      gapPx={8}
      style={{ layout: { padding: insets(4, 10), flexShrink: 0 } }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
        else if (event.key === 'Enter') step(event.shiftKey ? 1 : -1);
        else return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <SearchField
        autoFocus
        aria-label="Find in the terminal"
        placeholder="Find"
        value={query}
        onChange={look}
        style={{ layout: { flexGrow: 1, minWidth: px(120) } }}
      />
      <Text size={12} tone="muted" role="status">
        {query === '' ? '' : found.count === 0 ? 'Not found' : `${found.at + 1} of ${found.count}`}
      </Text>
      <Tools>
        <Tool label="Earlier" icon="chevron-up" action={() => step(-1)} />
        <Tool label="Later" icon="chevron-down" action={() => step(1)} />
        <Tool label="Close the search" icon="close" action={onClose} />
      </Tools>
    </Row>
  );
}
