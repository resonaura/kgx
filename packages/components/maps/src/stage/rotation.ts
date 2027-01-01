/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Ignore twist while the user is establishing the pinch. Spend the threshold once, then
 * follow small corrections immediately, even when the fingers reverse direction. */
export class MapRotation {
  private twist = 0;
  private engaged = false;

  reset(): void {
    this.twist = 0;
    this.engaged = false;
  }

  move(degrees: number): number {
    if (!Number.isFinite(degrees)) return 0;
    if (this.engaged) return degrees * 0.7;
    this.twist += degrees;
    if (Math.abs(this.twist) <= 7) return 0;
    this.engaged = true;
    return (this.twist - Math.sign(this.twist) * 7) * 0.7;
  }
}
