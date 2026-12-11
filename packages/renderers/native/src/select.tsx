/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import { createElement } from 'react';
import type { HostSelectProps } from '@kgx/host';
import { SelectInput } from '@kgx/ui';

/** Native rendering shares the kit picker; HTML-only form leaves occupy no native space. */
export function KgxSelect({ props }: { readonly props: HostSelectProps }) {
  if (props.ariaHidden || props.tabIndex === -1 || props.style?.pointerEvents === 'none')
    return null;
  return createElement(SelectInput, props);
}
