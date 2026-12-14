<!-- SPDX-License-Identifier: Apache-2.0. -->

# Python Guide (`kgx`)

## Prerequisites & Run

Use the bundled virtual environment inside `bindings/python/.venv` (with `_native` already compiled via maturin/PyO3):

```bash
bindings/python/.venv/bin/python bindings/python/examples/interactive_composition.py
```

## Declarative Composition, Events, Charts & Themes

- `kgx.Window(title=..., width=..., height=..., theme="mizu", appearance="dark", headless=False)`
  creates a native GPU desktop window (or headless scene for tests).
- Compose layout containers (`VStack`, `HStack`, `Spacer`, `Card`) with typography/metrics
  (`Heading`, `Text`, `Badge`, `Metric`), interactive triggers (`Button(label, on_click=...)`),
  and embedded GPU-textured charts (`ChartView(kgx.line(...))` / `ChartView(kgx.area(...))`).
- Event handlers dispatch during `win.tick()` / `win.run()`. Switching themes updates `win.theme`
  with `kgx.coerce_theme(name, appearance)` and re-mounts the scene cleanly.

See [interactive_composition.py](../../bindings/python/examples/interactive_composition.py) and
[ui_dashboard.py](../../bindings/python/examples/ui_dashboard.py).
