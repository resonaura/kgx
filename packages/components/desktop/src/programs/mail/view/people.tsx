/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
} from '@kgx/ir';
import { Box, Pressable, Text, TextInput } from '@kgx/ui';
import type { HostKeyEvent } from '@kgx/host';
import { useTranslation } from '../../../locale/i18n.js';
import type { Composer, ComposeLook, Field } from '../composer.js';
import { peopleLike, shownName } from '../library/people.js';
import type { Address, MailLibrary } from '../library/types.js';
import { Face, Hair, useLeaving } from './parts.js';

export const FIELD_NAMES = { to: 'To:', cc: 'Cc:', bcc: 'Bcc:' } as const;

export function FieldRow({
  label,
  children,
  trailing,
}: {
  readonly label: string;
  readonly children: React.ReactNode;
  readonly trailing?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          direction: 'row',
          alignItems: 'start',
          gap: px(8),
          width: pct(100),
          minHeight: px(34),
          padding: insets(4, 14, 4, 18),
          flexShrink: 0,
        },
      }}
    >
      <Hair side="bottom" />
      <Text size={13} tone="muted" style={{ layout: { flexShrink: 0, padding: insets(4, 0) } }}>
        {label}
      </Text>
      {children}
      {trailing}
    </Box>
  );
}

function Token({
  who,
  on,
  onPress,
}: {
  readonly who: Address;
  readonly on: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      ariaLabel={`${shownName(who)}, ${who.address}`}
      ariaPressed={on}
      title={who.address}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          height: px(24),
          padding: insets(0, 9),
          flexShrink: 0,
          maxWidth: pct(100),
        },
        corners: corners(12, 'round'),
        material: new SolidMaterial(on ? colorToken('accent') : colorToken('accent', 0.14)),
      }}
    >
      <Text
        size={12.5}
        style={{
          typography: { truncate: true, color: colorToken(on ? 'accentForeground' : 'accent') },
        }}
      >
        {shownName(who)}
      </Text>
    </Pressable>
  );
}

/** People as tokens, and a field that knows those who were written to. */
export function PeopleField({
  composer,
  look,
  library,
  field,
  start = false,
  trailing,
}: {
  readonly composer: Composer;
  readonly look: ComposeLook;
  readonly library: MailLibrary;
  readonly field: Field;
  /** Takes the keys as soon as its window has them. */
  readonly start?: boolean;
  readonly trailing?: React.ReactNode;
}): React.ReactElement {
  const t = useTranslation();
  const people = look[field];
  const text = look.typed[field];
  const [picked, setPicked] = React.useState<Address | null>(null);
  const [at, setAt] = React.useState(0);
  const [here, setHere] = React.useState(false);
  const input = React.useRef<unknown>(null);
  React.useEffect(() => {
    const { current } = input;
    if (!start || typeof current !== 'object' || current === null) return;
    if ('focus' in current && typeof current.focus === 'function') current.focus();
  }, [start]);
  const going = useLeaving(() => {
    setHere(false);
    setPicked(null);
    const { typed } = composer.look.state();
    if (typed[field].trim() !== '') composer.take(field, typed[field]);
  });
  const found = here ? peopleLike(library, text, people) : [];
  const chosen = Math.min(at, found.length - 1);
  const type = (next: string): void => {
    setPicked(null);
    setAt(0);
    composer.type(field, next);
  };
  const press = (event: HostKeyEvent): void => {
    const { key } = event;
    const who = found[chosen];
    if ((key === 'ArrowDown' || key === 'ArrowUp') && found.length > 0)
      setAt((chosen + (key === 'ArrowDown' ? 1 : -1) + found.length) % found.length);
    else if ((key === 'Enter' || key === 'Tab') && text.trim() !== '') {
      if (who) composer.put(field, who);
      else if (!composer.take(field, text) && key === 'Tab') return;
    } else if (key === 'Backspace' && text === '') {
      const last = picked ?? people.at(-1);
      if (!last) return;
      // The first time it is only chosen, so that nobody is lost by one letter too many.
      if (picked) composer.drop(field, last);
      setPicked(picked ? null : last);
    } else return;
    event.preventDefault();
  };
  return (
    <FieldRow label={t(FIELD_NAMES[field])} trailing={trailing}>
      <Box
        style={{
          layout: {
            position: 'relative',
            flexGrow: 1,
            width: px(0),
            minWidth: px(0),
            zIndex: here ? 5 : 0,
          },
        }}
      >
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              wrap: 'wrap',
              alignItems: 'center',
              gap: px(5),
              width: pct(100),
            },
          }}
        >
          {people.map((who) => (
            <Token
              key={who.address}
              who={who}
              on={picked === who}
              onPress={() => setPicked(picked === who ? null : who)}
            />
          ))}
          <TextInput
            ariaLabel={t(FIELD_NAMES[field])}
            value={text}
            inputRef={input}
            onChange={type}
            onKeyDown={press}
            onFocus={() => {
              going.stay();
              setHere(true);
            }}
            onBlur={going.leave}
            style={{
              layout: {
                flexGrow: 1,
                width: px(140),
                minWidth: px(120),
                height: px(24),
                padding: insets(0),
              },
              typography: { size: 13, color: colorToken('textPrimary') },
              material: new SolidMaterial(transparentColor),
            }}
          />
        </Box>
        {found.length > 0 && (
          <Box
            role="listbox"
            ariaLabel={t('Suggestions')}
            style={{
              layout: {
                position: 'absolute',
                display: 'flex',
                direction: 'column',
                inset: { left: px(-8), top: pct(100) },
                width: px(320),
                maxWidth: pct(100),
                padding: insets(5),
                zIndex: 6,
              },
              corners: corners(14, 'superellipse', 1.4),
              material: new SolidMaterial(colorToken('surfaceElevated')),
              border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
              shadows: [{ offsetX: 0, offsetY: 8, blurRadius: 28, color: rgba(0, 0, 0, 0.24) }],
            }}
          >
            {found.map((who, index) => (
              <Pressable
                key={who.address}
                role="option"
                ariaSelected={index === chosen}
                ariaLabel={`${shownName(who)}, ${who.address}`}
                onActivate={() => composer.put(field, who)}
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'row',
                    alignItems: 'center',
                    gap: px(9),
                    padding: insets(4, 8),
                    width: pct(100),
                  },
                  corners: corners(9, 'superellipse', 1.4),
                  material: new SolidMaterial(
                    index === chosen ? colorToken('selectionHighlight') : transparentColor,
                  ),
                }}
              >
                <Face who={who} />
                <Box
                  style={{
                    layout: { display: 'flex', direction: 'column', flexGrow: 1, width: px(0) },
                  }}
                >
                  <Text size={13} weight={600} style={{ typography: { truncate: true } }}>
                    {shownName(who)}
                  </Text>
                  <Text size={11.5} tone="muted" style={{ typography: { truncate: true } }}>
                    {who.address}
                  </Text>
                </Box>
              </Pressable>
            ))}
          </Box>
        )}
      </Box>
    </FieldRow>
  );
}
