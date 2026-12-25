/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '@kgx/desktop';
import { Calendar, firstEvents } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';

export default defineProgram({
  start: () => {
    const events = createValue(firstEvents());
    return { render: () => <Calendar value={events} /> };
  },
});
