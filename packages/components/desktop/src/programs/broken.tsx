/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, pct, SolidMaterial } from '@kgx/ir';
import { Button, KgxIcon, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../locale/i18n.js';

function Broken({ onAgain }: { readonly onAgain: () => void }): React.ReactElement {
  const t = useTranslation();
  return (
    <Stack
      justify="center"
      align="center"
      gapPx={12}
      style={{
        layout: { width: pct(100), height: pct(100) },
        material: new SolidMaterial(colorToken('surface')),
      }}
    >
      <KgxIcon name="warning" size={40} color={colorToken('textSecondary')} />
      <Text size={14} weight={600}>
        {t('This program stopped because of an error.')}
      </Text>
      <Button onClick={onAgain}>{t('Try Again')}</Button>
    </Stack>
  );
}

/** A window of a program inside its guard. */
const Drawn = ({ draw }: { readonly draw: () => React.ReactNode }) => (
  <ProgramGuard>{draw()}</ProgramGuard>
);

interface Props {
  readonly children: React.ReactNode;
}

/** A program that fails to draw keeps its trouble in its own window: the desktop goes on. */
export class ProgramGuard extends React.Component<Props, { readonly failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { readonly failed: boolean } {
    return { failed: true };
  }

  override render(): React.ReactNode {
    return this.state.failed ? (
      <Broken onAgain={() => this.setState({ failed: false })} />
    ) : (
      this.props.children
    );
  }
}

/** What draws the windows of programs, with each window guarded. */
export function guarded<Rest extends readonly unknown[]>(
  draw: (id: number, ...rest: Rest) => React.ReactNode,
): (id: number, ...rest: Rest) => React.ReactNode {
  return (id, ...rest) => <Drawn key={id} draw={() => draw(id, ...rest)} />;
}
