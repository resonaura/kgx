/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostMirrorProps, RenderContext } from '@kgx/host';
import { MIRROR_NAME, PageMirror } from './mirror.js';
import { compileStyleToReactCss } from './react-dom.js';

/** A box of the page once more. It looks for its source whenever it is rendered. */
function DomMirror({
  props: { source, style },
  context,
}: {
  readonly props: HostMirrorProps;
  readonly context: RenderContext;
}): React.ReactElement {
  const root = React.useRef<HTMLDivElement>(null);
  const [found, setFound] = React.useState<HTMLElement | null>(null);
  React.useLayoutEffect(() => {
    setFound(document.querySelector<HTMLElement>(`[${MIRROR_NAME}="${CSS.escape(source)}"]`));
  });
  React.useLayoutEffect(() => {
    if (!found || !root.current) return undefined;
    const mirror = new PageMirror(found, root.current);
    return () => mirror.close();
  }, [found]);
  return (
    <div
      ref={root}
      aria-hidden
      inert
      data-kgx-kind="mirror"
      style={{ position: 'relative', ...compileStyleToReactCss(style ?? {}, context).style }}
    />
  );
}

export const renderDomMirror = (
  props: HostMirrorProps,
  context: RenderContext,
): React.ReactElement => <DomMirror props={props} context={context} />;
