/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export interface Sample {
  points: Float32Array;
  embedding: Float32Array;
  live: number;
}
export type Direction = 'Center' | 'Left' | 'Right' | 'Up' | 'Down';
export const enrollment: readonly Direction[] = ['Center', 'Left', 'Up', 'Right', 'Down', 'Center'];
export type Security = 'balanced' | 'strict';
export function unlockChallenge(
  enrolled: number[][],
  attention: boolean,
  mode: Security = 'balanced',
) {
  if (!enrolled.length) throw new Error('No enrolled appearance');
  return new Challenge(
    mode === 'strict' ? directions() : ['Center', 'Center', 'Center'],
    enrolled,
    attention,
    mode !== 'strict',
  );
}
export function directions(): readonly Direction[] {
  const [seed] = crypto.getRandomValues(new Uint8Array(1));
  return [
    'Center',
    seed & 1 ? 'Left' : 'Right',
    seed & 2 ? 'Up' : 'Down',
    seed & 1 ? 'Right' : 'Left',
    'Center',
  ];
}

export function features({ points: p, embedding, live }: Sample) {
  if (
    p.length !== 1434 ||
    embedding.length !== 128 ||
    !p.every(Number.isFinite) ||
    !embedding.every(Number.isFinite) ||
    !Number.isFinite(live)
  )
    return;
  const x = (i: number) => p[i * 3],
    y = (i: number) => p[i * 3 + 1],
    z = (i: number) => p[i * 3 + 2];
  const distance = (a: number, b: number) => Math.hypot(x(a) - x(b), y(a) - y(b));
  const width = distance(234, 454);
  const left = distance(33, 133),
    right = distance(362, 263);
  if (width < 60 || left < 6 || right < 6 || Math.hypot(...embedding) < 0.01) return;
  const iris = (a: number, b: number, c: number) =>
    Math.abs(x(c) - (x(a) + x(b)) / 2) / distance(a, b);
  return {
    yaw: (x(1) - (x(234) + x(454)) / 2) / width,
    pitch: (y(1) - (y(33) + y(263) + y(61) + y(291)) / 4) / width,
    roll: Math.atan2(y(263) - y(33), x(263) - x(33)),
    depth: ((z(33) + z(263)) / 2 - z(1)) / width,
    offset: (x(1) - (x(33) + x(263)) / 2) / width,
    attention:
      distance(159, 145) / left > 0.12 &&
      distance(386, 374) / right > 0.12 &&
      iris(33, 133, 468) < 0.29 &&
      iris(362, 263, 473) < 0.29,
  };
}
export function similarity(a: Float32Array, b: number[]) {
  if (a.length !== 128 || b.length !== 128) return -1;
  return a.reduce((sum, v, i) => sum + v * b[i], 0) / (Math.hypot(...a) * Math.hypot(...b));
}

/** Relative nose displacement is a demo cue, not proof of depth from a single RGB camera. */
export class Challenge {
  private base?: ReturnType<typeof features>;
  private mismatch = 0;
  private suspicious = 0;
  private previous?: ReturnType<typeof features>;
  resetSequence() {
    if (!this.passive) return;
    this.previous = undefined;
    this.captured.length = 0;
  }
  readonly captured: number[][] = [];
  constructor(
    readonly steps: readonly Direction[],
    private readonly enrolled: number[][],
    private readonly attention = true,
    readonly passive = false,
  ) {}
  get cue() {
    return this.steps[this.captured.length];
  }
  accept(sample: Sample): 'next' | 'done' | 'spoof' | 'mismatch' | 'eyes' | 'pose' | 'lighting' {
    const f = features(sample);
    if (!f || f.depth < 0.035 || Math.abs(f.roll) > 0.55) {
      this.resetSequence();
      return 'pose';
    }
    if (this.attention && !f.attention) {
      this.resetSequence();
      return 'eyes';
    }
    if (sample.live < 0.65) {
      this.resetSequence();
      if (sample.live < 0.1 && ++this.suspicious >= 3) return 'spoof';
      return 'lighting';
    }
    this.suspicious = 0;
    const references = this.enrolled.length ? this.enrolled : this.captured.slice(0, 1);
    if (references.length && !references.some((b) => similarity(sample.embedding, b) > 0.46)) {
      this.resetSequence();
      return ++this.mismatch >= 3 ? 'mismatch' : 'pose';
    }
    this.mismatch = 0;
    if (this.passive) {
      // Three live, matching frames at a comfortable pose. Reject a frozen camera frame.
      const prev = this.previous;
      if (
        prev &&
        Math.hypot(f.offset - prev.offset, f.pitch - prev.pitch, f.depth - prev.depth) < 0.0001
      )
        return 'pose';
      this.previous = f;
      this.captured.push(Array.from(sample.embedding));
      return this.captured.length === this.steps.length ? 'done' : 'next';
    }
    if (!this.base) {
      if (Math.abs(f.yaw) > 0.09) return 'pose';
      this.base = f;
    }
    const yaw = f.yaw - this.base.yaw,
      pitch = f.pitch - this.base.pitch,
      offset = f.offset - this.base.offset;
    const matches = {
      Center: Math.abs(yaw) < 0.065 && Math.abs(pitch) < 0.06,
      Left: yaw > 0.08 && offset > 0.026,
      Right: yaw < -0.08 && offset < -0.026,
      Up: pitch < -0.037,
      Down: pitch > 0.037,
    };
    if (!matches[this.cue]) return 'pose';
    this.captured.push(Array.from(sample.embedding));
    return this.captured.length === this.steps.length ? 'done' : 'next';
  }
}
