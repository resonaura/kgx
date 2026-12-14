/* SPDX-License-Identifier: Apache-2.0. */
import { SERVICE_NAMES, type AppHost } from './services.js';

/** Snapshot support from an injected host, including hosts created in another JS realm. */
export function hostCapabilities(host: AppHost): Readonly<Record<string, boolean>> {
  const capabilities: Record<string, boolean> = {};
  for (const name of SERVICE_NAMES) capabilities[name] = host[name].support.supported;
  capabilities['files.open'] = host.dialogs.files?.openSupport.supported ?? false;
  capabilities['files.save'] = host.dialogs.files?.saveSupport.supported ?? false;
  return capabilities;
}
