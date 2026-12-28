/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { ColorValue } from '@kgx/ir';
import { WifiIcon } from '@kgx/shell';
import { KgxIcon, type SemanticIconName } from '@kgx/ui';
import { usePort, useShell } from '../view/context.js';

function Signal({ size, color }: { readonly size: number; readonly color: ColorValue }) {
  const { enabled, networks } = usePort(useShell().ports.wifi);
  const strength = networks.find(({ connected }) => connected)?.strength ?? 0;
  return <WifiIcon off={!enabled} strength={strength} size={size} color={color} />;
}

/** The mark of a control. That of the wireless network is the one of the menu bar. */
export function ControlGlyph({
  control,
  size,
  color,
}: {
  readonly control: { readonly id: string; readonly icon: SemanticIconName };
  readonly size: number;
  readonly color: ColorValue;
}): React.ReactElement {
  return control.id === 'wifi' ? (
    <Signal size={size} color={color} />
  ) : (
    <KgxIcon name={control.icon} size={size} color={color} />
  );
}
