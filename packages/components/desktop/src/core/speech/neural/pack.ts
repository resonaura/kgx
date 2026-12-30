/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Port } from '../../ports.js';

/** Supertonic 3 by Supertone Inc. Its weights come from their own place, as they were made. */
export const PACK = {
  name: 'Supertonic 3',
  by: 'Supertone Inc.',
  licence: 'OpenRAIL-M',
  page: 'https://huggingface.co/supertone-oss-archive/supertonic-3',
  from: 'https://huggingface.co/supertone-oss-archive/supertonic-3/resolve/main/',
} as const;

export interface PackFile {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
}
const file = (path: string, bytes: number, sha256: string): PackFile => ({ path, bytes, sha256 });

export const INDEX = 'onnx/unicode_indexer.json';
export const modelFile = (part: string): string => `onnx/${part}.onnx`;
export const styleFile = (style: string): string => `voice_styles/${style}.json`;

/** The largest comes last: what fails, fails soon. */
export const PACK_FILES: readonly PackFile[] = [
  file('LICENSE', 15007, '0d944a9110fed9a9602d60e0423a272903e7bd21ab060490774efc77c2275e9f'),
  file(
    'onnx/unicode_indexer.json',
    277676,
    '9bf7346e43883a81f8645c81224f786d43c5b57f3641f6e7671a7d6c493cb24f',
  ),
  file(
    'voice_styles/F1.json',
    292046,
    'bbdec6ee00231c2c742ad05483df5334cab3b52fda3ba38e6a07059c4563dbc2',
  ),
  file(
    'voice_styles/F2.json',
    292423,
    '7c722c6a72707b1a77f035d67f0d1351ba187738e06f7683e8c72b1df3477fc6',
  ),
  file(
    'voice_styles/F3.json',
    290794,
    '12f6ef2573baa2defa1128069cb59f203e3ab67c92af77b42df8a0e3a2f7c6ab',
  ),
  file(
    'voice_styles/F4.json',
    291808,
    'c2fa764c1225a76dfc3e2c73e8aa4f70d9ee48793860eb34c295fff01c2e032b',
  ),
  file(
    'voice_styles/F5.json',
    291479,
    '45966e73316415626cf41a7d1c6f3b4c70dbc1ba2bee5c1978ef0ce33244fc8d',
  ),
  file(
    'voice_styles/M1.json',
    291748,
    'e35604687f5d23694b8e91593a93eec0e4eca6c0b02bb8ed69139ab2ea6b0a5b',
  ),
  file(
    'voice_styles/M2.json',
    292055,
    'b76cbf62bac707c710cf0ae5aba5e31eea1a6339a9734bfae33ab98499534a50',
  ),
  file(
    'voice_styles/M3.json',
    290198,
    'ea1ac35ccb91b0d7ecad533a2fbd0eec10c91513d8951e3b25fbba99954e159b',
  ),
  file(
    'voice_styles/M4.json',
    291522,
    'ca8eefad4fcd989c9379032ff3e50738adc547eeb5e221b82593a6d7b3bac303',
  ),
  file(
    'voice_styles/M5.json',
    291469,
    'dd22b92740314321f8ae11c5e87f8dd60d060f15dd3a632b5adf77f471f77af2',
  ),
  file(
    'onnx/duration_predictor.onnx',
    3700147,
    'c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db',
  ),
  file(
    'onnx/text_encoder.onnx',
    36416150,
    'c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff',
  ),
  file(
    'onnx/vocoder.onnx',
    101424195,
    '085de76dd8e8d5836d6ca66826601f615939218f90e519f70ee8a36ed2a4c4ba',
  ),
  file(
    'onnx/vector_estimator.onnx',
    256534781,
    '883ac868ea0275ef0e991524dc64f16b3c0376efd7c320af6b53f5b780d7c61c',
  ),
];
export const PACK_BYTES = PACK_FILES.reduce((all, { bytes }) => all + bytes, 0);

export type PackState =
  | { readonly kind: 'absent' }
  | { readonly kind: 'getting'; readonly got: number }
  | { readonly kind: 'here' }
  /** The network, no room on the disk, or files that are not what they should be. */
  | { readonly kind: 'failed'; readonly reason: 'network' | 'room' | 'broken' };

/** The files of the voice on this computer. They are brought only when the person asks for them. */
export interface VoicePack extends Port<PackState> {
  readonly get: () => void;
  readonly cancel: () => void;
  readonly remove: () => void;
}
