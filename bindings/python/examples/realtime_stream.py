# SPDX-License-Identifier: Apache-2.0
"""Realtime streaming telemetry in a native KazumiGX GPU window."""

from __future__ import annotations

import math

import kgx


def main() -> None:
    stream = kgx.Stream(
        series=["train_loss", "val_loss"],
        capacity=240,
        title="Live Training Telemetry",
        subtitle="Mizu Dark · Ring buffer 240 steps",
        x_label="Step",
        y_label="Loss",
    )
    step = 0

    def push_next(s: kgx.Stream) -> None:
        nonlocal step
        step += 1
        t = step * 0.08
        s.push(math.exp(-t * 0.12) + 0.06 * math.sin(t * 2.1) + 0.15, x=step, series="train_loss")
        s.push(math.exp(-t * 0.10) + 0.05 * math.cos(t * 1.7) + 0.22, x=step, series="val_loss")

    stream.show(updater=push_next, interval=0.033)


if __name__ == "__main__":
    main()
