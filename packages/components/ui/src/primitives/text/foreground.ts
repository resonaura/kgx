/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createContext } from 'react';
import type { ColorValue } from '@kgx/ir';

export const ForegroundContext = createContext<ColorValue | undefined>(undefined);
