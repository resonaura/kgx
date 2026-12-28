/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { pageMeter } from '@kgx/desktop/meter';

// This is the first import of the page: what comes after it calls the browser through the meter.
pageMeter.install();
