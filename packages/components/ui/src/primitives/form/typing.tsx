/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px, rgba, SolidMaterial } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { Box, TextArea } from '../elements.js';

const CLEAR = rgba(0, 0, 0, 0);

export interface TypingFieldHandle {
  focus(): void;
  /** Gives the keyboard away. */
  blur(): void;
  /** Forgets what was written, when the caret goes elsewhere. */
  clear(): void;
}

const canFocus = (value: unknown): value is { focus: (options?: object) => void } =>
  typeof value === 'object' &&
  value !== null &&
  'focus' in value &&
  typeof value.focus === 'function';

/**
 * A field of the system that nobody sees. It takes what comes from a keyboard, a method that
 * composes letters, dictation or the clipboard, and tells the difference to what it had before.
 */
export function TypingField({
  handle,
  label,
  description,
  onText,
  onKey,
  onFocusChange,
}: {
  readonly handle: React.Ref<TypingFieldHandle>;
  readonly label: string;
  readonly description: string;
  readonly onText: (back: number, text: string) => void;
  /** Tells whether the key did something, so that the field does not take it too. */
  readonly onKey: (event: HostKeyEvent) => boolean;
  readonly onFocusChange: (focused: boolean) => void;
}) {
  const node = React.useRef<unknown>(null);
  const [value, setValue] = React.useState('');
  const had = React.useRef('');
  const used = React.useRef(false);
  /** What a slower host may still have in the field after it was cleared. */
  const stale = React.useRef('');
  const told = React.useRef(onFocusChange);
  React.useEffect(() => {
    told.current = onFocusChange;
  });
  const [clearing, setClearing] = React.useState(0);

  // The field first shows what it reported, and only then becomes empty: a host that was told of
  // both at once would see no change.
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
        // A field that has just come does not report this in every host.
        told.current(true);
      },
      blur: () => {
        const { current } = node;
        if (typeof current === 'object' && current !== null && 'blur' in current)
          if (typeof current.blur === 'function') current.blur();
        // Not every host can take it from a field, and none tells of what it did not do.
        told.current(false);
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
          // A host may give the text of a key although the key was used.
          setTimeout(() => {
            used.current = false;
          }, 0);
        }}
        onChange={(next) => {
          const before = had.current;
          if (stale.current !== '' && next.startsWith(stale.current)) {
            // Written before the field became empty, which it still will.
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
          // Beside the part that is in sight, with the caret of the field.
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
