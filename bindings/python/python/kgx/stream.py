# SPDX-License-Identifier: Apache-2.0
"""Live charts: a fixed-capacity ring buffer drawn by the shared KGX chart core."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any, Callable, Sequence

from . import _native
from ._data import to_float_list
from .themes import Theme, coerce_theme


class Stream:
    """Fixed-capacity ring-buffer chart for live training curves and telemetry."""

    def __init__(
        self,
        series: Sequence[str | dict[str, Any]] = ("value",),
        *,
        capacity: int = 512,
        title: str | None = None,
        subtitle: str | None = None,
        x_label: str | None = None,
        y_label: str | None = None,
        width: float = 720.0,
        height: float = 380.0,
        y_min: float | None = None,
        y_max: float | None = None,
        theme: str | Theme = "mizu",
        appearance: str | None = None,
        card_frame: bool = True,
    ) -> None:
        self.theme = coerce_theme(theme, appearance)
        series_defs: list[dict[str, Any]] = []
        self._series_names: dict[str, int] = {}
        for idx, item in enumerate(series):
            if isinstance(item, str):
                entry: dict[str, Any] = {"name": item, "areaFill": len(series) == 1}
            else:
                entry = dict(item)
            self._series_names[str(entry["name"])] = idx
            series_defs.append(entry)

        self.config: dict[str, Any] = {
            "capacity": int(capacity),
            "width": float(width),
            "height": float(height),
            "title": title,
            "subtitle": subtitle,
            "xLabel": x_label,
            "yLabel": y_label,
            "yMin": y_min,
            "yMax": y_max,
            "cardFrame": card_frame,
            "series": series_defs,
        }
        self._native = _native.NativeStream(
            json.dumps(self.config), None, None, self.theme.to_json()
        )

    def _resolve_series_idx(self, series: int | str) -> int:
        if isinstance(series, int):
            return series
        if series in self._series_names:
            return self._series_names[series]
        raise KeyError(f"Unknown stream series '{series}'")

    def push(self, y: float, *, x: float | None = None, series: int | str = 0) -> "Stream":
        idx = self._resolve_series_idx(series)
        xs = [float(x)] if x is not None else None
        self._native.push(idx, [float(y)], xs)
        return self

    def extend(self, ys: Any, *, xs: Any = None, series: int | str = 0) -> "Stream":
        idx = self._resolve_series_idx(series)
        y_list = to_float_list(ys)
        x_list = to_float_list(xs) if xs is not None else None
        self._native.push(idx, y_list, x_list)
        return self

    def length(self, series: int | str = 0) -> int:
        return self._native.len(self._resolve_series_idx(series))

    def clear(self) -> None:
        self._native.clear()

    def to_svg(self) -> str:
        return self._native.to_svg()

    def to_png(self, scale: float = 2.0) -> bytes:
        return self._native.to_png(float(scale))

    def to_rgba(self, scale: float = 2.0) -> tuple[int, int, bytes]:
        return self._native.to_rgba(float(scale))

    def to_pdf(self) -> bytes:
        return self._native.to_pdf()

    def save(self, path: str | Path, *, scale: float = 2.0) -> Path:
        target = Path(path)
        ext = target.suffix.lower()
        target.parent.mkdir(parents=True, exist_ok=True)
        if ext == ".svg":
            target.write_text(self.to_svg(), encoding="utf-8")
        elif ext == ".png":
            target.write_bytes(self.to_png(scale=scale))
        elif ext == ".pdf":
            target.write_bytes(self.to_pdf())
        else:
            raise ValueError(f"Unsupported output extension '{ext}'; use .svg, .png, or .pdf")
        return target

    def _repr_svg_(self) -> str:
        return self.to_svg()

    def _repr_png_(self) -> bytes:
        return self.to_png(scale=2.0)

    def show(
        self,
        *,
        updater: Callable[["Stream"], Any] | None = None,
        interval: float = 0.033,
        title: str | None = None,
        scale: float = 1.5,
        headless: bool = False,
        max_ticks: int | None = None,
    ) -> None:
        """Open a live native KGX window that renders incoming samples in real time."""
        from .ui import ChartView, Window

        w = int(round(float(self.config["width"])))
        h = int(round(float(self.config["height"])))
        view = ChartView(self, width=w, height=h, scale=scale)
        win = Window(
            title=title or str(self.config.get("title") or "KazumiGX Live Stream"),
            width=w + 24,
            height=h + 24,
            theme=self.theme,
            headless=headless,
        )
        win.mount(view)
        last_update = 0.0

        def on_tick() -> None:
            nonlocal last_update
            now = time.monotonic()
            if updater is not None and (now - last_update) >= interval:
                last_update = now
                updater(self)
                win.update_chart(view)

        win.run(max_ticks=max_ticks, on_tick=on_tick)
