# SPDX-License-Identifier: Apache-2.0
"""KazumiGX theme catalog and custom exported-theme loader."""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

from . import _native


@dataclass(frozen=True)
class ThemeColor:
    r: int
    g: int
    b: int
    a: float
    hex: str
    css: str

    @property
    def rgba(self) -> tuple[int, int, int, float]:
        return (self.r, self.g, self.b, self.a)


class Theme:
    """Resolved KGX theme data (Mizu dark by default) matching TypeScript renderers."""

    def __init__(self, data: dict[str, Any], raw_json: str) -> None:
        self._data = data
        self._raw_json = raw_json

    @classmethod
    def load(cls, name: str = "mizu", appearance: str | None = None) -> "Theme":
        """Load a built-in KGX theme (e.g. 'mizu', 'aero', 'classic-95', 'luna', 'shadcn')."""
        raw = _native.load_theme_json(name, appearance)
        return cls(json.loads(raw), raw)

    @classmethod
    def from_json(cls, raw_json: str) -> "Theme":
        """Load a custom theme exported via `@kgx/theme` `exportThemeData()`."""
        normalized = _native.validate_theme_json(raw_json)
        return cls(json.loads(normalized), normalized)

    @staticmethod
    def list() -> list[dict[str, Any]]:
        """List all built-in KGX themes and presets."""
        return json.loads(_native.list_themes_json())

    @property
    def id(self) -> str:
        return str(self._data["id"])

    @property
    def name(self) -> str:
        return str(self._data["name"])

    @property
    def family(self) -> str:
        return str(self._data["family"])

    @property
    def appearance(self) -> str:
        return str(self._data["appearance"])

    @property
    def palette_id(self) -> str:
        return str(self._data["paletteId"])

    @property
    def is_dark(self) -> bool:
        return self.appearance == "dark"

    @property
    def radii(self) -> dict[str, float]:
        return dict(self._data["radii"])

    @property
    def fonts(self) -> dict[str, str]:
        return dict(self._data["fontFamilies"])

    @property
    def chart_series(self) -> list[ThemeColor]:
        return [self._parse_color(entry) for entry in self._data.get("chartSeries", [])]

    @property
    def tokens(self) -> dict[str, Any]:
        return dict(self._data.get("tokens", {}))

    @property
    def materials(self) -> dict[str, Any]:
        return dict(self._data.get("materials", {}))

    def color(self, token: str) -> ThemeColor:
        colors = self._data["colors"]
        if token not in colors:
            raise KeyError(f"Theme '{self.id}' has no semantic color token '{token}'")
        return self._parse_color(colors[token])

    def hex(self, token: str) -> str:
        return self.color(token).hex

    def css(self, token: str) -> str:
        return self.color(token).css

    def to_json(self) -> str:
        return self._raw_json

    @staticmethod
    def _parse_color(entry: dict[str, Any]) -> ThemeColor:
        rgba = entry["rgba"]
        return ThemeColor(
            r=int(round(rgba[0])),
            g=int(round(rgba[1])),
            b=int(round(rgba[2])),
            a=float(rgba[3]),
            hex=str(entry["hex"]),
            css=str(entry["css"]),
        )

    def __repr__(self) -> str:
        return f"Theme(id={self.id!r}, palette={self.palette_id!r}, appearance={self.appearance!r})"


def coerce_theme(theme: str | Theme | None = "mizu", appearance: str | None = None) -> Theme:
    if isinstance(theme, Theme):
        return theme
    return Theme.load(theme or "mizu", appearance)
