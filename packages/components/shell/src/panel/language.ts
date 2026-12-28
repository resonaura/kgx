/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createContext } from 'react';

/** Hosts supply the localized UI labels. Network, device and user names are kept verbatim. */
export const PanelLanguage = createContext<(label: string) => string>((label) => label);
