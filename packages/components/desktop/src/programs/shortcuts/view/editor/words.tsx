/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Text, TextArea, TextInput } from '@kgx/ui';
import { useTranslation } from '../../../../locale/i18n.js';
import type { Ref, Words } from '../../library/types.js';
import type { Steps } from '../../library/steps.js';
import { refName } from '../../names.js';

/** A value of an earlier step, as a thing among words. */
export function RefPill({
  name,
  onRemove,
  onPress,
}: {
  readonly name: string;
  readonly onRemove?: () => void;
  readonly onPress?: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const label = (
    <Text size={12} weight={600} style={{ typography: { color: colorToken('accent') } }}>
      {name}
    </Text>
  );
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(3),
          height: px(22),
          padding: insets(0, onRemove ? 3 : 8, 0, 8),
          flexShrink: 0,
        },
        corners: corners(11, 'round'),
        material: new SolidMaterial(colorToken('accent', 0.16)),
      }}
    >
      {onPress ? (
        <Pressable
          ariaLabel={name}
          onActivate={onPress}
          style={{ material: new SolidMaterial(transparentColor) }}
        >
          {label}
        </Pressable>
      ) : (
        label
      )}
      {onRemove && (
        <Pressable
          ariaLabel={`${t('Remove')}: ${name}`}
          onActivate={onRemove}
          style={{
            layout: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(16),
              height: px(16),
            },
            corners: corners(8, 'round'),
          }}
        >
          <KgxIcon name="x" size={11} color={colorToken('accent')} />
        </Pressable>
      )}
    </Box>
  );
}

/** Words and values by turns; the first and the last are words, so that one can write anywhere. */
type Slot = { readonly text: string } | { readonly ref: Ref };
function slotsOf(words: Words): readonly Slot[] {
  const slots: Slot[] = [{ text: '' }];
  for (const word of words) {
    const last = slots.at(-1);
    if (typeof word !== 'string') slots.push({ ref: word }, { text: '' });
    else if (last && 'text' in last) slots[slots.length - 1] = { text: last.text + word };
  }
  return slots;
}
const wordsOf = (slots: readonly Slot[]): Words =>
  slots.flatMap((slot): readonly (string | Ref)[] =>
    'ref' in slot ? [slot.ref] : slot.text === '' ? [] : [slot.text],
  );

export interface WordsFieldProps {
  readonly label: string;
  readonly words: Words;
  readonly steps: Steps;
  /** What can be put among the words here. */
  readonly refs: readonly Ref[];
  readonly lines?: boolean;
  /** It is a script, and each letter counts. */
  readonly code?: boolean;
  readonly number?: boolean;
  readonly autoFocus?: boolean;
  readonly placeholder?: string;
  readonly onChange: (words: Words) => void;
  readonly onSubmit?: () => void;
}

/** A field for words with values among them. */
export function WordsField(props: WordsFieldProps): React.ReactElement {
  const {
    label,
    words,
    steps,
    refs,
    lines,
    code,
    number,
    autoFocus,
    placeholder,
    onChange,
    onSubmit,
  } = props;
  const t = useTranslation();
  const slots = slotsOf(words);
  const [at, setAt] = React.useState(slots.length - 1);
  const put = (index: number, text: string): void =>
    onChange(wordsOf(slots.map((slot, one) => (one === index ? { text } : slot))));
  const insert = (ref: Ref): void => {
    const index = slots[at] && 'text' in slots[at] ? at : slots.length - 1;
    // A number, or a field with one value alone, is that value.
    onChange(number ? [ref] : wordsOf(slots.toSpliced(index + 1, 0, { ref })));
    setAt(index + 2);
  };
  const several = slots.length > 1;
  const style = {
    typography: { size: 13, ...(code ? { fontFamily: 'mono' as const } : {}) },
    material: new SolidMaterial(transparentColor),
  };
  return (
    <Box style={{ layout: { display: 'flex', direction: 'column', gap: px(8), width: pct(100) } }}>
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            wrap: 'wrap',
            alignItems: 'center',
            gap: px(4),
            width: pct(100),
            minHeight: px(32),
            padding: insets(4, 8),
          },
          corners: corners(9, 'superellipse', 1.4),
          material: new SolidMaterial(colorToken('controlFill')),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
        }}
      >
        {slots.map((slot, index) => {
          if ('ref' in slot)
            return (
              <RefPill
                key={index}
                name={refName(slot.ref, steps, t)}
                onRemove={() => onChange(wordsOf(slots.toSpliced(index, 1)))}
              />
            );
          const rows = slot.text.split('\n').length;
          const own = {
            ariaLabel: several ? `${label} ${index / 2 + 1}` : label,
            value: slot.text,
            spellCheck: !code,
            onChange: (text: string) => put(index, text),
            onFocus: () => setAt(index),
            ...(several || placeholder === undefined ? {} : { placeholder }),
          };
          if (lines)
            return (
              <TextArea
                key={index}
                {...own}
                rows={Math.min(14, Math.max(several ? 1 : code ? 5 : 3, rows))}
                style={{ ...style, layout: { width: pct(100), padding: insets(2, 0) } }}
              />
            );
          const width = several
            ? { width: px(Math.max(14, slot.text.length * 7.6 + 10)) }
            : { flexGrow: 1, width: px(0) };
          return (
            <TextInput
              key={index}
              {...own}
              {...(autoFocus && index === slots.length - 1 ? { autoFocus: true } : {})}
              {...(number ? { inputMode: 'decimal' as const } : {})}
              {...(onSubmit ? { onSubmit } : {})}
              style={{ ...style, layout: { ...width, height: px(22) } }}
            />
          );
        })}
      </Box>
      {refs.length > 0 && (
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              wrap: 'wrap',
              gap: px(5),
              width: pct(100),
            },
          }}
        >
          {refs.map((ref) => (
            <RefPill
              key={`${ref.of} ${ref.id ?? ''}`}
              name={refName(ref, steps, t)}
              onPress={() => insert(ref)}
            />
          ))}
        </Box>
      )}
    </Box>
  );
}
