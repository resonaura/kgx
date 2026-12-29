/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DiskHealth } from '@kgx/desktop';
import { fields, number, texts, type Properties } from '../bus.js';

const FACE = 'org.freedesktop.UDisks2';
const ZERO_CELSIUS = 273.15;

/** What a drive says of itself. SATA and NVMe tell of the same with other words. */
export function healthOf(faces: Properties): DiskHealth {
  const ata = fields(faces[`${FACE}.Drive.Ata`]);
  const nvme = fields(faces[`${FACE}.NVMe.Controller`]);
  const kelvin = number(ata.SmartTemperature) || number(nvme.SmartTemperature);
  const hours =
    number(ata.SmartPowerOnSeconds) > 0
      ? Math.floor(number(ata.SmartPowerOnSeconds) / 3600)
      : number(nvme.SmartPowerOnHours);
  const more = {
    ...(kelvin > 0 ? { temperature: Math.round(kelvin - ZERO_CELSIUS) } : {}),
    ...(hours > 0 ? { hours } : {}),
  };
  // Nothing is known of a drive that has never been asked.
  if (number(ata.SmartUpdated) > 0 && ata.SmartEnabled === true)
    return { state: ata.SmartFailing === true ? 'failing' : 'verified', ...more };
  if (number(nvme.SmartUpdated) > 0)
    return {
      state: texts(nvme.SmartCriticalWarning).length > 0 ? 'failing' : 'verified',
      ...more,
    };
  return { state: 'unsupported' };
}

/** What only NVMe drives tell, and only when they are asked. */
export function wearOf(attributes: Properties): Pick<DiskHealth, 'worn' | 'starts'> {
  const { percent_used: worn, power_cycles: starts } = attributes;
  return {
    ...(typeof worn === 'number' ? { worn } : {}),
    ...(number(starts) > 0 ? { starts: number(starts) } : {}),
  };
}
