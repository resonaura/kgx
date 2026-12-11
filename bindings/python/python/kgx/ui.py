# SPDX-License-Identifier: Apache-2.0
"""Declarative Mizu-themed native desktop UI toolkit backed by the KazumiGX GPU engine."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any, Callable, Sequence

from . import _native
from .plot import Figure, Stream
from .themes import Theme, coerce_theme


class Node:
    """Base node in a declarative Python KGX UI tree."""

    def __init__(
        self,
        element_type: str,
        *,
        style: dict[str, Any] | None = None,
        text: str | None = None,
        children: Sequence["Node"] = (),
        on_click: Callable[[dict[str, Any]], Any] | None = None,
    ) -> None:
        self.element_type = element_type
        self.style: dict[str, Any] = dict(style or {})
        self.text = text
        self.children: list[Node] = list(children)
        self.on_click = on_click
        self.element_id: int | None = None

    def _resolve(self, theme: Theme) -> "Node":
        return self


class VStack(Node):
    def __init__(
        self,
        *children: Node,
        gap: float = 12,
        padding: float = 0,
        style: dict[str, Any] | None = None,
    ) -> None:
        merged: dict[str, Any] = {
            "display": "flex",
            "flexDirection": "column",
            "gap": gap,
        }
        if padding:
            merged["padding"] = padding
        if style:
            merged.update(style)
        super().__init__("div", style=merged, children=children)


class HStack(Node):
    def __init__(
        self,
        *children: Node,
        gap: float = 12,
        padding: float = 0,
        align: str = "center",
        style: dict[str, Any] | None = None,
    ) -> None:
        merged: dict[str, Any] = {
            "display": "flex",
            "flexDirection": "row",
            "alignItems": align,
            "gap": gap,
        }
        if padding:
            merged["padding"] = padding
        if style:
            merged.update(style)
        super().__init__("div", style=merged, children=children)


class Spacer(Node):
    def __init__(self) -> None:
        super().__init__("div", style={"flexGrow": 1})


class Card(Node):
    def __init__(
        self,
        *children: Node,
        padding: float = 18,
        gap: float = 10,
        style: dict[str, Any] | None = None,
    ) -> None:
        self._padding = padding
        self._gap = gap
        self._extra_style = dict(style or {})
        super().__init__("div", children=children)

    def _resolve(self, theme: Theme) -> Node:
        style: dict[str, Any] = {
            "display": "flex",
            "flexDirection": "column",
            "gap": self._gap,
            "padding": self._padding,
            "backgroundColor": theme.css("card"),
            "borderColor": theme.css("borderSubtle"),
            "borderWidth": 1,
            "borderRadius": min(theme.radii.get("card", 24), 24),
            "cornerSmoothing": 1.0,
        }
        style.update(self._extra_style)
        node = Node("div", style=style, children=self.children)
        return node


class Text(Node):
    def __init__(
        self,
        content: str,
        *,
        size: float = 13.5,
        weight: int = 400,
        muted: bool = False,
        color: str | None = None,
        style: dict[str, Any] | None = None,
    ) -> None:
        self._size = size
        self._weight = weight
        self._muted = muted
        self._color = color
        self._extra_style = dict(style or {})
        super().__init__("text", text=content)

    def _resolve(self, theme: Theme) -> Node:
        fg = self._color or theme.css("textSecondary" if self._muted else "textPrimary")
        style: dict[str, Any] = {
            "fontSize": self._size,
            "fontWeight": self._weight,
            "color": fg,
        }
        style.update(self._extra_style)
        return Node("text", style=style, text=self.text)


class Heading(Text):
    def __init__(self, content: str, *, size: float = 20.0, style: dict[str, Any] | None = None) -> None:
        super().__init__(content, size=size, weight=600, style=style)


class Badge(Node):
    def __init__(self, label: str, *, tone: str = "accent") -> None:
        self._label = label
        self._tone = tone
        super().__init__("div")

    def _resolve(self, theme: Theme) -> Node:
        bg = theme.css(self._tone) if self._tone in theme._data["colors"] else theme.css("soft")
        fg = theme.css("accentForeground" if self._tone == "accent" else "textPrimary")
        return Node(
            "div",
            style={
                "display": "flex",
                "alignItems": "center",
                "paddingLeft": 10,
                "paddingRight": 10,
                "paddingTop": 4,
                "paddingBottom": 4,
                "borderRadius": 999,
                "backgroundColor": bg,
            },
            children=[Node("text", text=self._label, style={"fontSize": 11.5, "fontWeight": 600, "color": fg})],
        )


class Metric(Node):
    """Compact KPI metric card for ML/telemetry dashboards."""

    def __init__(self, label: str, value: str, *, delta: str | None = None) -> None:
        self._label = label
        self._value = value
        self._delta = delta
        super().__init__("div")

    def _resolve(self, theme: Theme) -> Node:
        children: list[Node] = [
            Text(self._label, size=12, weight=500, muted=True),
            Text(self._value, size=24, weight=700),
        ]
        if self._delta:
            children.append(Text(self._delta, size=12, weight=500, color=theme.css("success")))
        return Card(*children, padding=16, gap=4, style={"minWidth": 150, "flexGrow": 1})


class Button(Node):
    def __init__(
        self,
        label: str,
        *,
        on_click: Callable[[dict[str, Any]], Any] | None = None,
        filled: bool = False,
        style: dict[str, Any] | None = None,
    ) -> None:
        self._label = label
        self._filled = filled
        self._extra_style = dict(style or {})
        super().__init__("div", on_click=on_click)

    def _resolve(self, theme: Theme) -> Node:
        bg = theme.css("controlAccent") if self._filled else theme.css("controlFill")
        fg = theme.css("accentForeground") if self._filled else theme.css("textPrimary")
        style: dict[str, Any] = {
            "display": "flex",
            "alignItems": "center",
            "justifyContent": "center",
            "height": 34,
            "paddingLeft": 14,
            "paddingRight": 14,
            "borderRadius": 999,
            "backgroundColor": bg,
            "borderColor": theme.css("borderSubtle"),
            "borderWidth": 1,
        }
        style.update(self._extra_style)
        return Node(
            "div",
            style=style,
            on_click=self.on_click,
            children=[Node("text", text=self._label, style={"fontSize": 13, "fontWeight": 500, "color": fg})],
        )


class ChartView(Node):
    """Embeds a static `Figure` or realtime `Stream` directly onto a GPU-textured `img` element."""

    def __init__(
        self,
        source: Figure | Stream,
        *,
        width: float | None = None,
        height: float | None = None,
        scale: float = 2.0,
    ) -> None:
        self.source = source
        self.scale = scale
        w = width if width is not None else float(
            source.spec.get("width", 720) if isinstance(source, Figure) else source.config.get("width", 720)
        )
        h = height if height is not None else float(
            source.spec.get("height", 420) if isinstance(source, Figure) else source.config.get("height", 420)
        )
        super().__init__("img", style={"width": w, "height": h})


class Window:
    """Native KazumiGX GPU window (supports `headless=True` for automated tests)."""

    def __init__(
        self,
        *,
        title: str = "KazumiGX",
        width: float = 960.0,
        height: float = 640.0,
        theme: str | Theme = "mizu",
        appearance: str | None = None,
        headless: bool = False,
    ) -> None:
        self.theme = coerce_theme(theme, appearance)
        self.headless = headless
        opts = {"title": title, "width": float(width), "height": float(height)}
        self._native = _native.NativeWindow(json.dumps(opts), headless)
        self._next_id = 1
        self._handlers: dict[int, Callable[[dict[str, Any]], Any]] = {}
        self._chart_views: list[ChartView] = []

    def mount(self, root: Node) -> None:
        """Compile a declarative Node tree into a retained-tree batch and upload ChartView textures."""
        self._handlers.clear()
        self._chart_views.clear()
        ops: list[list[Any]] = []

        container = Node(
            "div",
            style={
                "display": "flex",
                "flexDirection": "column",
                "width": "100%",
                "height": "100%",
                "padding": 16,
                "gap": 12,
                "backgroundColor": self.theme.css("background"),
                "color": self.theme.css("textPrimary"),
            },
            children=[root],
        )
        root_id = self._emit_node(container, ops)
        ops.append(["setRoot", root_id])
        self._native.apply_batch(json.dumps(ops))

        for cv in self._chart_views:
            self.update_chart(cv)

    def _emit_node(self, node: Node, ops: list[list[Any]]) -> int:
        resolved = node._resolve(self.theme)
        # Keep resolving compound wrappers (e.g. Metric -> Card -> div)
        while resolved is not node:
            node = resolved
            resolved = node._resolve(self.theme)

        elem_id = self._next_id
        self._next_id += 1
        node.element_id = elem_id
        ops.append(["createElement", elem_id, node.element_type])
        if node.style:
            ops.append(["setStyle", elem_id, node.style])
        if node.text is not None:
            ops.append(["setText", elem_id, node.text])
        if node.on_click is not None:
            self._handlers[elem_id] = node.on_click
            ops.append(["setEventListener", elem_id, "click", True])
        if isinstance(node, ChartView):
            self._chart_views.append(node)
        for child in node.children:
            child_id = self._emit_node(child, ops)
            ops.append(["appendChild", elem_id, child_id])
        return elem_id

    def update_chart(self, chart_view: ChartView) -> None:
        """Rasterize a ChartView and upload its raw RGBA pixels straight to its GPU texture."""
        if chart_view.element_id is None:
            raise RuntimeError("ChartView must be mounted in a Window before update_chart()")
        w, h, rgba = chart_view.source.to_rgba(scale=chart_view.scale)
        self._native.set_image_rgba(chart_view.element_id, w, h, rgba)

    def register_font(self, source: str | Path | bytes) -> None:
        data = Path(source).read_bytes() if isinstance(source, (str, Path)) else bytes(source)
        self._native.register_font(data)

    def list_fonts(self) -> list[str]:
        return self._native.list_fonts()

    def get_text(self) -> list[str]:
        return self._native.get_text()

    def size(self) -> tuple[float, float]:
        return self._native.size()

    def set_title(self, title: str) -> None:
        self._native.set_title(title)

    def tick(self) -> bool:
        running = self._native.tick()
        for raw in self._native.poll_events_json():
            ev = json.loads(raw)
            elem_id = int(ev.get("elementId", 0))
            if ev.get("eventType") == "click" and elem_id in self._handlers:
                self._handlers[elem_id](ev)
        return running

    def stop_headless(self) -> None:
        self._native.stop_headless()

    def run(
        self,
        *,
        max_ticks: int | None = None,
        on_tick: Callable[[], Any] | None = None,
        fps: float = 60.0,
    ) -> None:
        """Run the window loop until closed or `max_ticks` iterations complete."""
        frame_dt = 1.0 / max(1.0, fps)
        ticks = 0
        while self.tick():
            if on_tick is not None:
                on_tick()
            ticks += 1
            if max_ticks is not None and ticks >= max_ticks:
                break
            if not self.headless:
                time.sleep(frame_dt)
