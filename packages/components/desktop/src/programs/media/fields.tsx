/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Input, KgxIcon, Pressable, Row, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { tidyKeywords } from './keywords.js';

/** Words in a row that can be taken away, and a field for one more. */
export function Words({
  words,
  label,
  onChange,
}: {
  readonly words: readonly string[];
  readonly label: string;
  readonly onChange: (words: readonly string[]) => void;
}): React.ReactElement {
  const t = useTranslation();
  const [text, setText] = React.useState('');
  const add = (): void => {
    const next = tidyKeywords([...words, ...text.split(/[,;]/)]);
    setText('');
    if (next.length > words.length) onChange(next);
  };
  return (
    <Stack gapPx={6}>
      {words.length > 0 && (
        <Row wrap gapPx={4}>
          {words.map((word) => (
            <Row
              key={word}
              align="center"
              gapPx={2}
              style={{
                layout: { padding: insets(2, 4, 2, 9), maxWidth: pct(100) },
                corners: corners(99, 'round'),
                material: new SolidMaterial(colorToken('textPrimary', 0.08)),
              }}
            >
              <Text
                size={11}
                style={{ layout: { minWidth: px(0) }, typography: { truncate: true } }}
              >
                {word}
              </Text>
              <Pressable
                ariaLabel={t('Remove {name}', { name: word })}
                onActivate={() => onChange(words.filter((other) => other !== word))}
                style={{
                  layout: { padding: insets(3) },
                  corners: corners(99, 'round'),
                  material: new SolidMaterial(transparentColor),
                }}
              >
                <KgxIcon name="close" size={9} color={colorToken('textSecondary')} />
              </Pressable>
            </Row>
          ))}
        </Row>
      )}
      <Input
        aria-label={label}
        placeholder={label}
        value={text}
        onChange={setText}
        onSubmit={add}
        onBlur={add}
      />
    </Stack>
  );
}

/** A field that is written down when the person leaves it. */
export function Line({
  value,
  label,
  onKeep,
}: {
  readonly value: string;
  readonly label: string;
  readonly onKeep: (value: string) => void;
}): React.ReactElement {
  const [text, setText] = React.useState(value);
  React.useEffect(() => setText(value), [value]);
  const keep = (): void => {
    if (text.trim() !== value) onKeep(text.trim());
  };
  return (
    <Input
      aria-label={label}
      placeholder={label}
      value={text}
      onChange={setText}
      onSubmit={keep}
      onBlur={keep}
    />
  );
}
