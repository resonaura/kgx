/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px, SolidMaterial } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { Box, TextArea } from '@kgx/ui';
import { CLEAR } from './look.js';

export interface FieldHandle {
  focus(): void;
  clear(): void;
}

const canFocus = (value: unknown): value is { focus: (options?: object) => void } =>
  typeof value === 'object' &&
  value !== null &&
  'focus' in value &&
  typeof value.focus === 'function';

/** Hidden system TextArea capturing keyboard input, IME composition, dead keys, and paste. */
export function Field({
  handle,
  label,
  description,
  onText,
  onKey,
  onFocusChange,
}: {
  readonly handle: React.Ref<FieldHandle>;
  readonly label: string;
  readonly description: string;
  readonly onText: (back: number, text: string) => void;
  readonly onKey: (event: HostKeyEvent) => boolean;
  readonly onFocusChange: (focused: boolean) => void;
}) {
  const node = React.useRef<unknown>(null);
  const [value, setValue] = React.useState('');
  const had = React.useRef('');
  const used = React.useRef(false);
  const stale = React.useRef('');
  const told = React.useRef(onFocusChange);
  React.useEffect(() => {
    told.current = onFocusChange;
  });
  const [clearing, setClearing] = React.useState(0);

  React.useEffect(() => {
    if (clearing === 0) return undefined;
    stale.current = had.current;
    had.current = '';
    setValue('');
    const timer = setTimeout(() => {
      stale.current = '';
    }, 120);
    return () => clearTimeout(timer);
  }, [clearing]);

  const clear = React.useCallback(() => {
    if (had.current !== '') setClearing((before) => before + 1);
  }, []);

  React.useImperativeHandle(
    handle,
    () => ({
      focus: () => {
        if (!canFocus(node.current)) return;
        node.current.focus({ preventScroll: true });
        told.current(true);
      },
      clear,
    }),
    [clear],
  );

  return (
    <Box
      style={{
        layout: { position: 'absolute', width: px(2), height: px(18), overflow: 'hidden' },
        pointerEvents: 'none',
      }}
    >
      <TextArea
        textAreaRef={node}
        bareKeys
        ariaLabel={`${label}. ${description}`}
        value={value}
        rows={1}
        spellCheck={false}
        onFocus={() => onFocusChange(true)}
        onBlur={() => onFocusChange(false)}
        onKeyDown={(event) => {
          used.current = onKey(event);
          if (!used.current) return;
          event.preventDefault();
          setTimeout(() => {
            used.current = false;
          }, 0);
        }}
        onChange={(next) => {
          const before = had.current;
          if (stale.current !== '' && next.startsWith(stale.current)) {
            const more = next.slice(stale.current.length);
            onText(0, more);
            stale.current = next;
            had.current = '';
            setValue('');
            return;
          }
          had.current = next;
          setValue(next);
          if (used.current) {
            setClearing((count) => count + 1);
            return;
          }
          let same = 0;
          while (same < before.length && before[same] === next[same]) same += 1;
          onText(before.length - same, next.slice(same));
          if (next.length > 200 || next.includes('\n')) clear();
        }}
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(6), top: px(0) },
            width: px(200),
            height: px(18),
          },
          material: new SolidMaterial(CLEAR),
          border: { width: 0, style: 'none', color: CLEAR },
          typography: { size: 13, color: CLEAR },
        }}
      />
    </Box>
  );
}
