/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import type { UiStyleSpec } from '@kgx/ir';
import { Pressable } from '../primitives/elements.js';
import { useRouter } from './context.js';
import type { RouteTo } from './location.js';
import type { RouterNavigateOptions } from './router.js';

export interface RouterLinkProps {
  readonly to: RouteTo;
  readonly replace?: boolean;
  readonly state?: unknown;
  readonly keepQuery?: boolean | readonly string[];
  readonly onPress?: () => void;
  readonly isDisabled?: boolean;
  readonly ariaLabel?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children: React.ReactNode;
}

/**
 * Cross-platform navigation link backed by KGX `<Pressable>`, working identically across
 * DOM, WASM, native desktop windows, and mobile React Native.
 */
export function RouterLink({
  to,
  replace,
  state,
  keepQuery,
  onPress,
  isDisabled,
  ariaLabel,
  className,
  style,
  children,
}: RouterLinkProps): React.ReactElement {
  const router = useRouter();
  const handlePress = React.useCallback(() => {
    onPress?.();
    const options: RouterNavigateOptions = { replace, state, keepQuery };
    router.navigate(to, options);
  }, [keepQuery, onPress, replace, router, state, to]);

  return (
    <Pressable
      onPress={handlePress}
      disabled={isDisabled}
      ariaLabel={ariaLabel}
      className={className}
      style={style}
    >
      {children}
    </Pressable>
  );
}
