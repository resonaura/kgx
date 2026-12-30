/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { OrbitPreset } from '@kgx/canvas';
import type { CastDeviceCategory } from '../cast/discovery.js';
import type { Member, Role, SpatialRoomScene } from './sync.js';

export type SpeakerFormFactor =
  'monitor' | 'pod' | 'center' | 'subwoofer' | 'height' | 'soundbar' | 'tower' | 'hub';

export type StageCameraPresetId = 'perspective' | 'top' | 'front' | 'pov';

export function inferSpeakerForm(
  role: Role,
  category?: CastDeviceCategory,
  name = '',
): SpeakerFormFactor {
  if (role === 'LFE') return 'subwoofer';
  if (role === 'TFL' || role === 'TFR') return 'height';
  if (role === 'soundbar') return 'soundbar';
  const hay = name.toLowerCase();
  if (/sub|lfe|bass/.test(hay)) return 'subwoofer';
  if (/homepod|nest audio|nest mini|echo|pod|mini/.test(hay)) return 'pod';
  if (/soundbar|beam|arc|sonos bar|bar|oled|tv|bravia/.test(hay)) {
    return role === 'FC' || role === 'stereo' ? 'soundbar' : 'monitor';
  }
  if (role === 'FC') return 'center';
  if (category === 'soundbar' || category === 'tv') {
    return role === 'SL' || role === 'SR' || role === 'BL' || role === 'BR'
      ? 'monitor'
      : 'soundbar';
  }
  if (category === 'speaker') return 'pod';
  if (category === 'smart_display' || category === 'apple_tv' || category === 'set_top_box') {
    return 'hub';
  }
  if (category === 'speaker_group') return 'tower';
  return 'monitor';
}

/**
 * Converts a room member's physical coordinates (0..width, 0..height, 0..depth) centered around
 * the listener sweet-spot into Haus's 3D studio stage coordinates (floor radius ~3.35 m).
 */
export function memberToStagePosition(
  member: Member,
  scene: SpatialRoomScene,
  form: SpeakerFormFactor,
): readonly [number, number, number] {
  const lx = scene.listener.x;
  const lz = scene.listener.z;
  const maxSpan = Math.max(scene.width, scene.depth, 4);
  const scale = Math.min(1, 5.4 / maxSpan);
  const x = Math.max(-2.75, Math.min(2.75, (member.x - lx) * scale));
  const z = Math.max(-2.55, Math.min(2.45, (member.z - lz) * scale + 0.08));
  const defaultY =
    form === 'subwoofer'
      ? 0.3
      : form === 'tower'
        ? 0.58
        : form === 'soundbar'
          ? 0.56
          : form === 'center'
            ? 0.56
            : form === 'height'
              ? 2.32
              : form === 'pod'
                ? 0.88
                : 0.94;
  const y =
    form === 'subwoofer'
      ? 0.3
      : form === 'tower'
        ? 0.58
        : Math.max(0.28, Math.min(2.6, member.y > 0.05 ? member.y : defaultY));
  return [x, y, z];
}

export function stageVariantOf(members: readonly Member[]): 'surround' | 'stereo' | 'overview' {
  if (
    members.length === 2 &&
    members.some((m) => m.role === 'FL') &&
    members.some((m) => m.role === 'FR')
  ) {
    return 'stereo';
  }
  const surroundRoles = new Set<Role>([
    'FC',
    'LFE',
    'SL',
    'SR',
    'BL',
    'BR',
    'TFL',
    'TFR',
    'soundbar',
  ]);
  if (members.some((m) => surroundRoles.has(m.role))) return 'surround';
  return 'overview';
}

export function getStageCameraPreset(
  preset: StageCameraPresetId,
  stereo: boolean,
  hasHeight: boolean,
): OrbitPreset {
  if (preset === 'top') {
    return {
      azimuth: 0,
      polar: 0.22,
      radius: stereo ? 5.2 : 6.9,
      target: [0, 0.35, stereo ? -0.4 : -0.06],
    };
  }
  if (preset === 'front') {
    return {
      azimuth: 0,
      polar: 1.32,
      radius: stereo ? 4.45 : 6.1,
      target: [0, hasHeight ? 1.0 : 0.72, stereo ? -0.75 : -0.2],
    };
  }
  if (preset === 'pov') {
    return {
      azimuth: 0,
      polar: 1.44,
      radius: 2.35,
      target: [0, 0.88, -1.55],
    };
  }
  return {
    azimuth: stereo ? 0.32 : 0.46,
    polar: stereo ? 1.04 : hasHeight ? 0.94 : 1.02,
    radius: stereo ? 4.85 : hasHeight ? 6.75 : 6.25,
    target: [0, hasHeight ? 0.84 : 0.58, stereo ? -0.48 : -0.1],
  };
}
