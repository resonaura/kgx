/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { Box, KgxIcon, Pressable } from '@kgx/ui';
import type { PrintingState } from '../../../core/printing.js';
import type { PrintLook, PrintSession } from '../session.js';
import type { Source } from '../signs.js';

export const useLook = ({ view }: PrintSession): PrintLook =>
  React.useSyncExternalStore(view.subscribe, view.state, view.state);
export const usePrinting = ({ port }: PrintSession): PrintingState =>
  React.useSyncExternalStore(port.subscribe, port.state, port.state);

/** A small button at the end of a line. */
export function Deed({
  label,
  icon,
  action,
}: {
  readonly label: string;
  readonly icon: Source;
  readonly action: (() => void) | undefined;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      disabled={!action}
      onActivate={action}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(24),
          height: px(24),
          flexShrink: 0,
        },
        corners: corners(12, 'round'),
        material: new SolidMaterial(transparentColor),
        opacity: action ? 1 : 0.3,
        states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.1)) } },
      }}
    >
      <KgxIcon icon={icon} size={14} color={colorToken('textSecondary')} />
    </Pressable>
  );
}

/** A place that prints what is let go over it, from this system or from the computer around it. */
export function Target({
  session,
  id,
  printer,
  style,
  children,
}: {
  readonly session: PrintSession;
  readonly id: string;
  readonly printer: string | undefined;
  readonly style: UiStyleSpec;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const { over } = useLook(session);
  const { targets } = session;
  const [held, setHeld] = React.useState(false);
  React.useEffect(() => () => void targets.delete(id), [targets, id]);
  const on = printer !== undefined && (held || over === printer);
  return (
    <Box
      onBoundsChange={(bounds) => {
        if (printer === undefined) targets.delete(id);
        else targets.set(id, { bounds, printer });
      }}
      onDragOver={(event) => {
        event.preventDefault();
        setHeld(true);
      }}
      onDragEnd={() => setHeld(false)}
      onDrop={(event) => {
        event.preventDefault();
        setHeld(false);
        const { files } = event.dataTransfer;
        session.attempt(async () => {
          if (printer === undefined) throw new Error('No printer is added yet.');
          await session.printFiles(printer, await droppedFiles(files));
        });
      }}
      style={{
        ...style,
        material: new SolidMaterial(on ? colorToken('accent', 0.16) : transparentColor),
      }}
    >
      {children}
    </Box>
  );
}

/** Files of the computer that are let go over something. */
async function droppedFiles(
  list: ArrayLike<File> | null | undefined,
): Promise<readonly { readonly name: string; readonly bytes: Uint8Array }[]> {
  return Promise.all(
    Array.from(list ?? []).map(async (file) => ({
      name: file.name,
      bytes: new Uint8Array(await file.arrayBuffer()),
    })),
  );
}

export const FILL = { layout: { width: pct(100) } } as const;
