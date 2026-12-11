# SPDX-License-Identifier: Apache-2.0
"""Quickstart ML plotting with NumPy, pandas, Mizu theme, and SVG/PNG/PDF export."""

from __future__ import annotations

import math
from pathlib import Path

import kgx


def main(out_dir: Path | None = None) -> None:
    target = out_dir or Path("out")
    epochs = list(range(1, 41))
    train = [math.exp(-e / 12.0) + 0.04 for e in epochs]
    val = [math.exp(-e / 14.0) + 0.09 for e in epochs]

    fig = kgx.line(
        {"train_loss": train, "val_loss": val},
        x=epochs,
        title="ResNet Training Loss",
        subtitle="Mizu Dark · AdamW lr=3e-4",
        x_label="Epoch",
        y_label="Cross-Entropy Loss",
        y_scale="log",
    )
    fig.save(target / "training_loss.svg")
    fig.save(target / "training_loss.png")
    fig.save(target / "training_loss.pdf")

    cm = kgx.heatmap(
        [[92, 4, 1], [3, 88, 5], [2, 6, 91]],
        rows=["Cat", "Dog", "Fox"],
        cols=["Cat", "Dog", "Fox"],
        title="Validation Confusion Matrix",
        theme="mizu",
        appearance="light",
    )
    cm.save(target / "confusion_matrix.svg")


if __name__ == "__main__":
    main()
