/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { Photos } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';

export default defineProgram({ start: () => ({ render: () => <Photos /> }) });
