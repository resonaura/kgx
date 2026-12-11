# SPDX-License-Identifier: Apache-2.0
"""Mizu-themed plotting API for Python data science, ML, notebooks, and live GPU windows."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any, Callable, Mapping, Sequence

from . import _native
from ._data import (
    extract_matrix,
    extract_named_series,
    is_dataframe,
    is_series,
    to_float_list,
    to_string_list,
)
from .themes import Theme, coerce_theme


def register_font(source: str | Path | bytes) -> None:
    """Register a TrueType/OpenType font for crisp PNG/RGBA chart rendering."""
    data = Path(source).read_bytes() if isinstance(source, (str, Path)) else bytes(source)
    _native.register_chart_font(data)


class Figure:
    """Immutable rendered KGX chart figure supporting SVG, PNG, PDF, Jupyter, and live windows."""

    def __init__(self, spec: dict[str, Any], theme: Theme) -> None:
        self.spec = spec
        self.theme = theme
        self._native = _native.NativeChart(json.dumps(spec), None, None, theme.to_json())

    def with_theme(self, theme: str | Theme, appearance: str | None = None) -> "Figure":
        return Figure(self.spec, coerce_theme(theme, appearance))

    def to_svg(self) -> str:
        return self._native.to_svg()

    def to_png(self, scale: float = 2.0) -> bytes:
        return self._native.to_png(float(scale))

    def to_rgba(self, scale: float = 2.0) -> tuple[int, int, bytes]:
        return self._native.to_rgba(float(scale))

    def to_pdf(self) -> bytes:
        return self._native.to_pdf()

    def save(self, path: str | Path, *, scale: float = 2.0) -> Path:
        """Save figure to `.svg`, `.png`, or `.pdf` based on file extension."""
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

    # Rich Jupyter / IPython display hooks
    def _repr_svg_(self) -> str:
        return self.to_svg()

    def _repr_png_(self) -> bytes:
        return self.to_png(scale=2.0)

    def show(
        self,
        *,
        title: str | None = None,
        scale: float = 2.0,
        headless: bool = False,
        max_ticks: int | None = None,
    ) -> None:
        """Open a native KazumiGX window displaying this figure."""
        from .ui import ChartView, Window

        w = int(round(float(self.spec.get("width", 720))))
        h = int(round(float(self.spec.get("height", 420))))
        win_title = title or str(self.spec.get("title") or "KazumiGX Figure")
        win = Window(
            title=win_title,
            width=w + 24,
            height=h + 24,
            theme=self.theme,
            headless=headless,
        )
        win.mount(ChartView(self, width=w, height=h, scale=scale))
        win.run(max_ticks=max_ticks)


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


def _base_spec(
    kind: str,
    *,
    width: float = 720.0,
    height: float = 420.0,
    title: str | None = None,
    subtitle: str | None = None,
    x_label: str | None = None,
    y_label: str | None = None,
    show_grid: bool = True,
    show_legend: bool | None = None,
    card_frame: bool = True,
    x_scale: str = "linear",
    y_scale: str = "linear",
    x_min: float | None = None,
    x_max: float | None = None,
    y_min: float | None = None,
    y_max: float | None = None,
    decimation: str = "auto",
) -> dict[str, Any]:
    spec: dict[str, Any] = {
        "kind": kind,
        "width": float(width),
        "height": float(height),
        "showGrid": show_grid,
        "cardFrame": card_frame,
        "xScale": x_scale,
        "yScale": y_scale,
        "decimation": decimation,
    }
    if title is not None:
        spec["title"] = title
    if subtitle is not None:
        spec["subtitle"] = subtitle
    if x_label is not None:
        spec["xLabel"] = x_label
    if y_label is not None:
        spec["yLabel"] = y_label
    if show_legend is not None:
        spec["showLegend"] = show_legend
    if x_min is not None:
        spec["xMin"] = float(x_min)
    if x_max is not None:
        spec["xMax"] = float(x_max)
    if y_min is not None:
        spec["yMin"] = float(y_min)
    if y_max is not None:
        spec["yMax"] = float(y_max)
    return spec


def line(
    data: Any,
    y: Any = None,
    *,
    x: Any = None,
    label: str | None = None,
    area: bool = False,
    dashed: bool = False,
    points: bool = False,
    band: tuple[Any, Any] | None = None,
    color: str | None = None,
    theme: str | Theme = "mizu",
    appearance: str | None = None,
    **kwargs: Any,
) -> Figure:
    """Plot one or more line/area series from lists, NumPy arrays, dicts, or pandas DataFrames."""
    series_list, inferred_x = extract_named_series(data, y=y, x=x, label=label)
    for idx, s in enumerate(series_list):
        if area:
            s["areaFill"] = True
        if dashed:
            s["dashed"] = True
        if points:
            s["showPoints"] = True
        if color is not None and idx == 0:
            s["color"] = color
        if band is not None and idx == 0:
            s["bandLow"] = to_float_list(band[0])
            s["bandHigh"] = to_float_list(band[1])
    if "x_label" not in kwargs and inferred_x is not None:
        kwargs["x_label"] = inferred_x
    spec = _base_spec("area" if area else "line", **kwargs)
    spec["series"] = series_list
    return Figure(spec, coerce_theme(theme, appearance))


def area(data: Any, y: Any = None, **kwargs: Any) -> Figure:
    """Plot an area chart (shorthand for `line(..., area=True)`)."""
    return line(data, y, area=True, **kwargs)


def bar(
    data: Any,
    y: Any = None,
    *,
    categories: Sequence[str] | None = None,
    stacked: bool = False,
    horizontal: bool = False,
    label: str = "value",
    theme: str | Theme = "mizu",
    appearance: str | None = None,
    **kwargs: Any,
) -> Figure:
    """Plot grouped, stacked, or horizontal bars from lists, dicts, NumPy arrays, or DataFrames."""
    cats: list[str]
    series_list: list[dict[str, Any]]
    if is_dataframe(data):
        cats = to_string_list(categories if categories is not None else data.index)
        cols = (
            [y]
            if isinstance(y, str)
            else ([str(c) for c in y] if y is not None else [str(c) for c in data.columns])
        )
        series_list = [{"name": col, "y": to_float_list(data[col])} for col in cols]
    elif isinstance(data, Mapping):
        if data and all(isinstance(v, (int, float)) for v in data.values()):
            cats = [str(k) for k in data.keys()]
            series_list = [{"name": label, "y": [float(v) for v in data.values()]}]
        else:
            series_list = [{"name": str(k), "y": to_float_list(v)} for k, v in data.items()]
            max_len = max((len(s["y"]) for s in series_list), default=0)
            cats = to_string_list(categories) if categories is not None else [str(i + 1) for i in range(max_len)]
    elif y is not None:
        cats = to_string_list(data)
        series_list = [{"name": label, "y": to_float_list(y)}]
    else:
        ys = to_float_list(data)
        cats = to_string_list(categories) if categories is not None else [str(i + 1) for i in range(len(ys))]
        series_list = [{"name": label, "y": ys}]

    spec = _base_spec("bar", **kwargs)
    spec["categories"] = cats
    spec["barMode"] = "stacked" if stacked else "grouped"
    spec["horizontal"] = horizontal
    spec["series"] = series_list
    return Figure(spec, coerce_theme(theme, appearance))


def scatter(
    x: Any,
    y: Any = None,
    *,
    data: Any = None,
    size: Any = None,
    label: str = "points",
    trendline: bool = False,
    color: str | None = None,
    theme: str | Theme = "mizu",
    appearance: str | None = None,
    **kwargs: Any,
) -> Figure:
    """Plot a scatter or bubble chart with optional OLS linear regression trendline."""
    if data is not None and is_dataframe(data):
        xs = to_float_list(data[x])
        ys = to_float_list(data[y])
        kwargs.setdefault("x_label", str(x))
        kwargs.setdefault("y_label", str(y))
        sizes = to_float_list(data[size]) if isinstance(size, str) else to_float_list(size)
    else:
        xs = to_float_list(x)
        ys = to_float_list(y)
        sizes = to_float_list(size) if size is not None else []
        if is_series(x) and getattr(x, "name", None):
            kwargs.setdefault("x_label", str(x.name))
        if is_series(y) and getattr(y, "name", None):
            kwargs.setdefault("y_label", str(y.name))

    entry: dict[str, Any] = {"name": label, "x": xs, "y": ys}
    if sizes:
        entry["sizes"] = sizes
    if color is not None:
        entry["color"] = color
    spec = _base_spec("scatter", **kwargs)
    spec["trendline"] = trendline
    spec["series"] = [entry]
    return Figure(spec, coerce_theme(theme, appearance))


def hist(
    values: Any,
    *,
    bins: int | None = None,
    color: str | None = None,
    theme: str | Theme = "mizu",
    appearance: str | None = None,
    **kwargs: Any,
) -> Figure:
    """Plot a histogram (auto Freedman-Diaconis/Sturges or explicit bin count)."""
    spec = _base_spec("histogram", **kwargs)
    spec["values"] = to_float_list(values)
    if bins is not None:
        spec["bins"] = int(bins)
    if color is not None:
        spec["series"] = [{"name": "hist", "color": color}]
    return Figure(spec, coerce_theme(theme, appearance))


def box(
    groups: Mapping[str, Any] | Any,
    *,
    theme: str | Theme = "mizu",
    appearance: str | None = None,
    **kwargs: Any,
) -> Figure:
    """Plot Tukey 1.5*IQR boxplots from a dict of arrays or a pandas DataFrame."""
    if is_dataframe(groups):
        group_specs = [
            {"label": str(col), "values": to_float_list(groups[col])} for col in groups.columns
        ]
    elif isinstance(groups, Mapping):
        group_specs = [
            {"label": str(k), "values": to_float_list(v)} for k, v in groups.items()
        ]
    else:
        group_specs = [{"label": "distribution", "values": to_float_list(groups)}]

    spec = _base_spec("box-plot", **kwargs)
    spec["groups"] = group_specs
    return Figure(spec, coerce_theme(theme, appearance))


def heatmap(
    matrix: Any,
    *,
    rows: Sequence[str] | None = None,
    cols: Sequence[str] | None = None,
    show_values: bool = True,
    theme: str | Theme = "mizu",
    appearance: str | None = None,
    **kwargs: Any,
) -> Figure:
    """Plot a heatmap / confusion matrix from a 2D list, NumPy array, or pandas DataFrame."""
    vals, inferred_rows, inferred_cols = extract_matrix(matrix)
    row_labels = to_string_list(rows) if rows is not None else (inferred_rows or [])
    col_labels = to_string_list(cols) if cols is not None else (inferred_cols or [])
    spec = _base_spec("heatmap", **kwargs)
    spec["heatmap"] = {
        "rows": row_labels,
        "cols": col_labels,
        "values": vals,
        "showValues": show_values,
    }
    return Figure(spec, coerce_theme(theme, appearance))


def sparkline(
    values: Any,
    *,
    width: float = 200.0,
    height: float = 64.0,
    color: str | None = None,
    theme: str | Theme = "mizu",
    appearance: str | None = None,
    **kwargs: Any,
) -> Figure:
    """Plot a compact inline sparkline."""
    ys = to_float_list(values)
    entry: dict[str, Any] = {"name": "spark", "y": ys, "areaFill": True}
    if color is not None:
        entry["color"] = color
    spec = _base_spec("sparkline", width=width, height=height, **kwargs)
    spec["series"] = [entry]
    return Figure(spec, coerce_theme(theme, appearance))
