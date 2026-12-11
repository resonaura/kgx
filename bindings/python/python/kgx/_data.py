# SPDX-License-Identifier: Apache-2.0
"""Duck-typed ingestion of Python sequences, NumPy ndarrays, and pandas Series/DataFrames."""

from __future__ import annotations

import math
from typing import Any, Mapping, Sequence


def is_dataframe(obj: Any) -> bool:
    return (
        hasattr(obj, "columns")
        and hasattr(obj, "index")
        and hasattr(obj, "iloc")
        and callable(getattr(obj, "to_dict", None))
    )


def is_series(obj: Any) -> bool:
    return (
        hasattr(obj, "index")
        and hasattr(obj, "name")
        and hasattr(obj, "to_numpy")
        and not hasattr(obj, "columns")
    )


def to_float_list(values: Any) -> list[float]:
    """Convert list, tuple, generator, NumPy ndarray, or pandas Series to list[float]."""
    if values is None:
        return []
    if hasattr(values, "to_numpy"):
        values = values.to_numpy()
    if hasattr(values, "tolist"):
        raw = values.tolist()
    else:
        raw = list(values)
    out: list[float] = []
    for item in raw:
        if item is None:
            out.append(math.nan)
        else:
            try:
                out.append(float(item))
            except (TypeError, ValueError):
                out.append(math.nan)
    return out


def to_string_list(values: Any) -> list[str]:
    if values is None:
        return []
    if hasattr(values, "tolist"):
        raw = values.tolist()
    else:
        raw = list(values)
    return [str(v) for v in raw]


def numeric_index_or_range(index: Any, length: int) -> list[float]:
    try:
        xs = to_float_list(index)
        if len(xs) == length and all(math.isfinite(v) for v in xs):
            return xs
    except Exception:
        pass
    return [float(i) for i in range(length)]


def extract_matrix(matrix: Any) -> tuple[list[list[float]], list[str] | None, list[str] | None]:
    """Extract a 2D numeric matrix plus optional row/col labels from list, ndarray, or DataFrame."""
    if is_dataframe(matrix):
        rows = to_string_list(matrix.index)
        cols = to_string_list(matrix.columns)
        vals = [to_float_list(row) for row in matrix.to_numpy().tolist()]
        return vals, rows, cols
    if hasattr(matrix, "tolist"):
        raw = matrix.tolist()
    else:
        raw = list(matrix)
    vals = [to_float_list(row) for row in raw]
    return vals, None, None


def extract_named_series(
    data: Any,
    y: Any = None,
    x: Any = None,
    label: str | None = None,
) -> tuple[list[dict[str, Any]], str | None]:
    """
    Normalize common data-science call shapes into KGX series specs:
      - `line(ys)` or `line(xs, ys)`
      - `line({"train": ys1, "val": ys2}, x=epochs)`
      - `line(pandas_series)`
      - `line(pandas_dataframe)` or `line(df, x="epoch", y=["train", "val"])`
    Returns `(series_list, inferred_x_label)`.
    """
    inferred_x_label: str | None = None

    if is_dataframe(data):
        df = data
        if isinstance(x, str):
            x_vals = to_float_list(df[x])
            inferred_x_label = x
            skip_col = x
        elif x is not None:
            x_vals = to_float_list(x)
            skip_col = None
        else:
            x_vals = numeric_index_or_range(df.index, len(df))
            if getattr(df.index, "name", None):
                inferred_x_label = str(df.index.name)
            skip_col = None

        if isinstance(y, str):
            cols = [y]
        elif isinstance(y, Sequence) and not isinstance(y, (str, bytes)):
            cols = [str(c) for c in y]
        else:
            cols = [str(c) for c in df.columns if str(c) != skip_col]

        series_list: list[dict[str, Any]] = []
        for col in cols:
            vals = to_float_list(df[col])
            if any(math.isfinite(v) for v in vals):
                series_list.append({"name": col, "x": x_vals, "y": vals})
        return series_list, inferred_x_label

    if isinstance(data, Mapping):
        x_vals = to_float_list(x) if x is not None else []
        series_list = []
        for name, values in data.items():
            ys = to_float_list(values)
            xs = x_vals if x_vals else [float(i) for i in range(len(ys))]
            series_list.append({"name": str(name), "x": xs, "y": ys})
        return series_list, None

    if is_series(data) and y is None:
        ys = to_float_list(data)
        xs = to_float_list(x) if x is not None else numeric_index_or_range(data.index, len(ys))
        name = label or (str(data.name) if data.name is not None else "series")
        if getattr(data.index, "name", None):
            inferred_x_label = str(data.index.name)
        return [{"name": name, "x": xs, "y": ys}], inferred_x_label

    if y is not None:
        xs = to_float_list(data)
        ys = to_float_list(y)
        name = label or (str(getattr(y, "name", None)) if is_series(y) and y.name is not None else "series")
        return [{"name": name, "x": xs, "y": ys}], None

    ys = to_float_list(data)
    xs = to_float_list(x) if x is not None else [float(i) for i in range(len(ys))]
    return [{"name": label or "series", "x": xs, "y": ys}], None
