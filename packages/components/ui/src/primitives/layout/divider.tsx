/* SPDX-License-Identifier: Apache-2.0. */
import type { ReactElement } from 'react';
import type { HostDividerProps } from '@kgx/host';
import { colorToken, pct, px, SolidMaterial } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';

export interface DividerProps extends HostDividerProps {
  /** Override the host element while retaining the resolved KGX geometry and style. */
  readonly render?: (props: HostDividerProps) => ReactElement;
}

export function Divider({
  orientation = 'horizontal',
  isDecorative,
  style,
  render,
  ...rest
}: DividerProps): ReactElement {
  const ctx = useKgxUi();
  const vertical = orientation === 'vertical';
  const props: HostDividerProps = {
    ...rest,
    ...(orientation === 'vertical' || isDecorative !== undefined ? { orientation } : {}),
    ...(isDecorative !== undefined ? { isDecorative } : {}),
    style: composeStyles(
      {
        layout: vertical ? { width: px(1), height: pct(100) } : { width: pct(100), height: px(1) },
        material: new SolidMaterial(colorToken('border')),
      },
      style,
    ),
  };
  if (render) return render(props);
  return ctx.contentHost.renderDivider?.(props, ctx) ?? ctx.host.renderDivider(props, ctx);
}
