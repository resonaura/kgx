# SPDX-License-Identifier: Apache-2.0
"""Interactive Python composition example demonstrating state updates, events, charts, and theme switching."""

from __future__ import annotations

import kgx


def build_tree(theme_name: str, count: int, fig: kgx.Figure, on_inc, on_switch) -> kgx.Node:
    return kgx.VStack(
        kgx.HStack(
            kgx.Heading(f"Python Console ({theme_name})"),
            kgx.Spacer(),
            kgx.Badge(f"Clicks: {count}"),
            kgx.Button("Increment", filled=True, on_click=on_inc),
            kgx.Button("Switch Theme", on_click=on_switch),
        ),
        kgx.HStack(
            kgx.Metric("Active Events", str(count), delta="+1 per click"),
            kgx.Metric("Theme", theme_name),
        ),
        kgx.Card(kgx.ChartView(fig)),
        gap=12,
    )


def main() -> None:
    state = {"count": 1, "theme": "mizu", "appearance": "dark"}

    win = kgx.Window(
        title="KazumiGX Python Composition",
        width=820,
        height=540,
        theme=state["theme"],
        appearance=state["appearance"],
        headless=True,
    )

    def redraw() -> None:
        fig = kgx.line(
            [1, 2, 3, 4],
            [12, 18, 15 + state["count"], 24 + state["count"]],
            label="throughput",
            title=f"Throughput ({state['theme']} {state['appearance']})",
            width=640,
            height=260,
        )
        win.theme = kgx.themes.coerce_theme(state["theme"], state["appearance"])
        win.mount(build_tree(f"{state['theme']}/{state['appearance']}", state["count"], fig, on_inc, on_switch))

    def on_inc(_event: dict) -> None:
        state["count"] += 1
        redraw()

    def on_switch(_event: dict) -> None:
        state["theme"] = "aero" if state["theme"] == "mizu" else "mizu"
        state["appearance"] = "light" if state["appearance"] == "dark" else "dark"
        redraw()

    redraw()
    assert "Clicks: 1" in " ".join(win.get_text())
    # Simulate an interactive state update & theme toggle cleanly headless.
    on_switch({})
    on_inc({})
    win.tick()
    texts = win.get_text()
    assert "Clicks: 2" in " ".join(texts) and "aero/light" in " ".join(texts)
    print("Python composition verified:", texts[:4])
    win.stop_headless()


if __name__ == "__main__":
    main()
