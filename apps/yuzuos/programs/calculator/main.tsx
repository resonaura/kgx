/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '@kgx/desktop';
import { Calculator, NO_SUM } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';

export default defineProgram({
  start: () => {
    const sum = createValue(NO_SUM);
    return { render: () => <Calculator value={sum} /> };
  },
});
