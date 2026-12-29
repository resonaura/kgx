/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { px } from '@kgx/ir';
import { Row, Stack, Text, Toggle } from '@kgx/ui';
import { Tile, type Route } from './navigation.js';

/** The head of a page about something that is as a whole on or off. */
export function PageSwitch({
  page,
  label,
  hint,
  isOn,
  disabled,
  onChange,
}: {
  readonly page: Route;
  readonly label: string;
  readonly hint: string;
  readonly isOn: boolean;
  readonly disabled: boolean;
  readonly onChange: (on: boolean) => void;
}) {
  return (
    <Row gapPx={12} align="center">
      <Tile id={page} size={32} />
      <Stack gapPx={1} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
        <Text size={13} weight={600}>
          {label}
        </Text>
        <Text size={12} tone="secondary">
          {hint}
        </Text>
      </Stack>
      <Toggle aria-label={label} isOn={isOn} isDisabled={disabled} onIsOnChange={onChange} />
    </Row>
  );
}
