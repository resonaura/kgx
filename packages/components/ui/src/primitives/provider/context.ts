/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { KgxUiContextValue } from '../context.js';

/** The raw context behind `useKgxUi`. Internal: a scope that changes one field provides it again. */
export const KgxUiContext = React.createContext<KgxUiContextValue | null>(null);
