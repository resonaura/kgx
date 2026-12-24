/* SPDX-License-Identifier: Apache-2.0. */

/**
 * Imported before React, which picks its build as it is loaded. The development build takes several
 * times as long for a large tree and is not what an application ships. NODE_ENV=development measures it.
 */
process.env.NODE_ENV ??= "production"
