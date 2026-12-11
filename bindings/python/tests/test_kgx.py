# SPDX-License-Identifier: Apache-2.0
"""End-to-end tests for the KazumiGX Python UI and plotting toolkit."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd
import pytest

import kgx


def test_themes_default_mizu_and_all_families() -> None:
    catalog = kgx.Theme.list()
    assert len(catalog) == 30
    mizu = kgx.Theme.load()
    assert mizu.id == "mizu"
    assert mizu.appearance == "dark"
    assert mizu.hex("background") == "#000000"
    assert len(mizu.chart_series) >= 6

    aero = kgx.Theme.load("aero", "light")
    assert aero.id == "aero"
    assert aero.appearance == "light"
    classic95 = kgx.Theme.load("classic-95")
    assert classic95.id == "classic"

    roundtrip = kgx.Theme.from_json(mizu.to_json())
    assert roundtrip.hex("card") == mizu.hex("card")


def test_numpy_and_pandas_line_area_bar_scatter_hist_box_heatmap_sparkline(tmp_path: Path) -> None:
    x = np.linspace(0, 10, 200)
    df = pd.DataFrame(
        {
            "epoch": x,
            "train_loss": np.exp(-x / 3.0) + 0.05,
            "val_loss": np.exp(-x / 3.5) + 0.12,
        }
    )

    fig = kgx.line(df, x="epoch", y=["train_loss", "val_loss"], title="ML Loss", y_scale="log")
    svg = fig._repr_svg_()
    png = fig._repr_png_()
    pdf = fig.to_pdf()
    assert svg.startswith("<svg ") and "ML Loss" in svg and "train_loss" in svg
    assert png.startswith(b"\x89PNG\r\n\x1a\n")
    assert pdf.startswith(b"%PDF-1.4\n") and pdf.endswith(b"%%EOF\n")

    fig.save(tmp_path / "loss.svg")
    fig.save(tmp_path / "loss.png", scale=1.0)
    fig.save(tmp_path / "loss.pdf")
    assert (tmp_path / "loss.svg").read_text(encoding="utf-8").startswith("<svg ")
    assert (tmp_path / "loss.png").read_bytes().startswith(b"\x89PNG\r\n\x1a\n")
    assert (tmp_path / "loss.pdf").read_bytes().startswith(b"%PDF-1.4\n")

    # Theme switching
    light = fig.with_theme("mizu", "light")
    assert light.to_svg() != svg

    # Area with error band
    y = np.sin(x)
    band_fig = kgx.area(x, y, band=(y - 0.2, y + 0.2), title="Band")
    assert "<svg " in band_fig.to_svg()

    # Bar from dict and DataFrame
    bar_df = pd.DataFrame({"v1": [12, 24, 18], "v2": [15, 30, 22]}, index=["CPU", "GPU", "NPU"])
    assert "<svg " in kgx.bar(bar_df, title="Bench").to_svg()
    assert "<svg " in kgx.bar({"A": 10, "B": 25}, horizontal=True, theme="classic-95").to_svg()

    # Scatter from DataFrame with trendline
    sc = kgx.scatter("epoch", "train_loss", data=df, trendline=True, title="Scatter")
    assert "R²" in sc.to_svg()

    # Histogram from NumPy array
    rng = np.random.default_rng(7)
    samples = rng.normal(0.0, 1.0, size=1000)
    assert "<svg " in kgx.hist(samples, bins=16, title="Gaussian").to_svg()

    # BoxPlot from DataFrame
    bp_df = pd.DataFrame({"CNN": rng.normal(0.85, 0.03, 50), "ViT": rng.normal(0.91, 0.02, 50)})
    assert "ViT" in kgx.box(bp_df, title="Accuracy").to_svg()

    # Confusion matrix heatmap from DataFrame
    cm = pd.DataFrame([[48, 2], [3, 47]], index=["Cat", "Dog"], columns=["Cat", "Dog"])
    hm = kgx.heatmap(cm, title="Confusion")
    assert "Cat" in hm.to_svg() and "48" in hm.to_svg()

    # Sparkline from pandas Series
    sp = kgx.sparkline(pd.Series([1.0, 2.5, 2.0, 3.8, 4.2], name="gpu"))
    assert sp.to_png(scale=1.0).startswith(b"\x89PNG\r\n\x1a\n")


def test_realtime_stream_and_headless_window_dashboard() -> None:
    stream = kgx.Stream(
        series=["train", "val"],
        capacity=16,
        title="Live Stream",
        width=360,
        height=200,
    )
    stream.extend(np.linspace(1.0, 0.2, 25), series="train")
    stream.extend(np.linspace(1.2, 0.3, 25), series="val")
    assert stream.length("train") == 16
    assert stream.length("val") == 16
    assert "Live Stream" in stream.to_svg()

    win = kgx.Window(title="Headless Dashboard", width=800, height=500, headless=True)
    chart_view = kgx.ChartView(stream, scale=1.0)
    win.mount(
        kgx.VStack(
            kgx.HStack(
                kgx.Heading("Training Monitor"),
                kgx.Spacer(),
                kgx.Badge("Mizu"),
                kgx.Button("Step", filled=True),
            ),
            kgx.HStack(
                kgx.Metric("Loss", "0.200", delta="-12%"),
                kgx.Metric("Epoch", "25"),
            ),
            kgx.Card(chart_view),
        )
    )

    assert win.size() == (800.0, 500.0)
    texts = win.get_text()
    assert "Training Monitor" in texts
    assert "Loss" in texts
    assert "0.200" in texts

    # Push live updates and upload straight to the GPU texture slot
    stream.push(0.15, series="train")
    win.update_chart(chart_view)
    assert win.tick() is True
    assert isinstance(win.list_fonts(), list)
    win.stop_headless()
    assert win.tick() is False


def test_invalid_save_extension_raises(tmp_path: Path) -> None:
    fig = kgx.line([1, 2, 3])
    with pytest.raises(ValueError, match="Unsupported output extension"):
        fig.save(tmp_path / "chart.bmp")
