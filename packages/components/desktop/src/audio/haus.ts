/* SPDX-License-Identifier: Apache-2.0 */

import type { Member } from './sync.js';
/** The authenticated transport is supplied by the Haus client. No bearer tokens in profiles. */
export interface HausRequest {
  (path: string, body?: Record<string, unknown>): Promise<unknown>;
}
export class HausAudio {
  constructor(
    private request: HausRequest,
    private routeId: string,
  ) {}
  private route() {
    return '/api/media/routes/' + encodeURIComponent(this.routeId) + '/sync';
  }
  sync() {
    return this.request(this.route());
  }
  offset(deviceId: string, offsetMs: number) {
    if (!Number.isFinite(offsetMs) || offsetMs < -500 || offsetMs > 2000)
      throw new RangeError('offset');
    return this.request(this.route() + '/offset', { deviceId, offsetMs });
  }
  calibrate(deviceIds: string[], captureMode: 'mobile-app' | 'desktop-mic' | 'mobile-browser') {
    return this.request('/api/media/calibration/sessions', {
      routeId: this.routeId,
      captureMode,
      deviceIds,
      trialsPerSpeaker: 3,
    });
  }
}
export function hausMember(m: Member) {
  const assignedRoles =
    m.role === 'stereo' || m.role === 'soundbar' || m.role === 'zone' ? ['FL', 'FR'] : [m.role];
  return {
    physicalDeviceId: m.id,
    assignedRoles,
    volumeTrimDb: m.trim,
    delayOffsetMs: m.offset,
    muted: false,
    ...(m.filter !== 'off' ? { crossoverHz: m.hz } : {}),
  };
}
