/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import {
  colorToken,
  corners,
  insets,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { ActionMenu, Box, Pressable, TextArea, TextInput } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { fieldsOf, type FormField } from '../pdf/forms.js';
import type { PdfPageModel } from '../pdf/types.js';
import type { ViewerSession } from '../session.js';

/** The place where something is written, over the page. The page is white in the dark too. */
function Writing({
  field,
  place,
  size,
  onDone,
}: {
  readonly field: FormField;
  readonly place: NonNullable<UiStyleSpec['layout']>;
  readonly size: number;
  readonly onDone: (value: string | null, step: -1 | 0 | 1) => void;
}): React.ReactElement {
  const [value, setValue] = React.useState(field.value);
  const done = React.useRef(false);
  const finish = (kept: string | null, step: -1 | 0 | 1 = 0): void => {
    // Leaving with a key also takes the focus away, which is not a second time.
    if (done.current) return;
    done.current = true;
    onDone(kept, step);
  };
  const props = {
    value,
    autoFocus: true,
    ariaLabel: field.name,
    maxLength: field.longest,
    onChange: setValue,
    onBlur: () => finish(value),
    onKeyDown: (event: HostKeyEvent) => {
      if (event.key === 'Tab') {
        event.preventDefault();
        finish(value, event.shiftKey ? -1 : 1);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        finish(null);
      } else if (event.key === 'Enter' && !field.lines) {
        event.preventDefault();
        finish(value);
      }
      event.stopPropagation();
    },
    style: {
      layout: { ...place, padding: insets(field.lines ? 2 : 0, 2) },
      material: new SolidMaterial(rgba(255, 255, 255)),
      typography: { fontSize: size, color: rgba(0, 0, 0) },
      border: { width: 1, style: 'solid' as const, color: colorToken('accent') },
      corners: corners(2),
    },
  };
  return field.lines ? (
    <TextArea {...props} />
  ) : (
    <TextInput {...props} inputType={field.secret ? 'password' : 'text'} />
  );
}

/** Everything on a page of a form that can be filled in. */
export function Fields({
  session,
  page,
  width,
  height,
  scale,
}: {
  readonly session: ViewerSession;
  readonly page: PdfPageModel;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
}): React.ReactElement {
  const t = useTranslation();
  // The markup of a page changes with every line that is drawn; its fields do not.
  const { width: wide, height: high, rotation, origin, source } = page;
  const fields = React.useMemo(
    () => fieldsOf({ width: wide, height: high, rotation, origin, source }),
    [wide, high, rotation, origin, source],
  );
  const [writing, setWriting] = React.useState<number | null>(null);
  const [listed, setListed] = React.useState<number | null>(null);
  const step = (by: -1 | 0 | 1): void => {
    const places = fields.filter(({ kind, fixed, open }) => !fixed && (kind === 'text' || open));
    const at = places.findIndex(({ id }) => id === writing);
    setWriting(by === 0 ? null : (places[at + by]?.id ?? null));
  };
  return (
    <>
      {fields.map((field) => {
        const { id, box, kind, fixed, value } = field;
        if (fixed) return null;
        const place = {
          position: 'absolute' as const,
          inset: { left: px(box.x * width), top: px(box.y * height) },
          width: px(box.width * width),
          height: px(box.height * height),
        };
        if (writing === id) {
          const tall = box.height * height;
          const size = field.size > 0 ? field.size * scale : Math.min(12 * scale, tall * 0.68);
          return (
            <Writing
              key={id}
              field={field}
              place={place}
              size={size}
              onDone={(next, by) => {
                if (next !== null) session.fillField(field, next);
                step(by);
              }}
            />
          );
        }
        const on = kind === 'check' || kind === 'radio' ? value === field.on : undefined;
        const press = (): void => {
          if (kind === 'check') session.fillField(field, on ? '' : field.on);
          else if (kind === 'radio') session.fillField(field, field.on);
          else if (kind === 'choice' && !field.open) setListed(listed === id ? null : id);
          else setWriting(id);
        };
        const button = (
          <Pressable
            role={kind === 'check' ? 'checkbox' : kind === 'radio' ? 'radio' : 'button'}
            ariaLabel={field.name || t('Form field')}
            {...(on === undefined ? {} : { ariaChecked: on })}
            onActivate={press}
            style={{
              layout: { width: place.width, height: place.height, padding: insets(0) },
              corners: corners(2),
              material: new SolidMaterial(colorToken('accent', 0.12)),
              states: { hover: { material: new SolidMaterial(colorToken('accent', 0.22)) } },
              border: { width: 0, style: 'solid', color: transparentColor },
            }}
          />
        );
        return (
          <Box key={id} style={{ layout: place }}>
            {kind === 'choice' && !field.open ? (
              <ActionMenu
                open={listed === id}
                onOpenChange={(open) => setListed(open ? id : null)}
                aria-label={field.name || t('Form field')}
                align="start"
                items={field.options.map((one) => ({
                  label: one.label,
                  checked: one.value === value,
                  onSelect: () => session.fillField(field, one.value),
                }))}
                trigger={button}
              />
            ) : (
              button
            )}
          </Box>
        );
      })}
    </>
  );
}
