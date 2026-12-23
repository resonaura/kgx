/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export interface HostRangeInputProps {
  /** Distance between a rail endpoint and the center of the thumb at that endpoint. */
  readonly thumbInset?: number;
  readonly id?: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly disabled?: boolean;
  readonly ariaLabel?: string;
  readonly onPressStart?: () => void;
  readonly onPressEnd?: () => void;
  readonly onChange?: (value: number) => void;
  /**
   * The value that a person settled on. A drag that the system took away did not settle: it says
   * the value it began with to `onChange` and nothing here.
   */
  readonly onChangeEnd?: (value: number) => void;
}
