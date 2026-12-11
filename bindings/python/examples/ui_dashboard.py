# SPDX-License-Identifier: Apache-2.0
"""Mizu-themed native Python desktop dashboard with KPI cards and an embedded live chart."""

from __future__ import annotations

import math

import kgx


def main() -> None:
    epochs = list(range(1, 31))
    loss_fig = kgx.area(
        epochs,
        [math.exp(-e / 10.0) + 0.08 for e in epochs],
        label="loss",
        title="Loss Trajectory",
        x_label="Epoch",
        y_label="Loss",
        width=880,
        height=380,
    )

    win = kgx.Window(title="KazumiGX ML Dashboard", width=940, height=620, theme="mizu")
    win.mount(
        kgx.VStack(
            kgx.HStack(
                kgx.Heading("Experiment #42"),
                kgx.Spacer(),
                kgx.Badge("Mizu Dark"),
                kgx.Button("Export PNG", filled=True, on_click=lambda _: loss_fig.save("loss.png")),
            ),
            kgx.HStack(
                kgx.Metric("Validation Loss", "0.142", delta="-18.4%"),
                kgx.Metric("Top-1 Accuracy", "94.8%", delta="+2.1%"),
                kgx.Metric("Throughput", "1,420 img/s"),
            ),
            kgx.Card(kgx.ChartView(loss_fig)),
            gap=14,
        )
    )
    win.run()


if __name__ == "__main__":
    main()
