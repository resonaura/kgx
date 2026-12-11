# KazumiGX for Python (`kazumigx` / `import kgx`)

Native GPU UI toolkit and Mizu-themed plotting library for data science, machine learning,
Jupyter notebooks, and desktop apps. Powered by the shared Rust `kgx_charts` core and the
KazumiGX native engine via PyO3 + maturin.

## Quickstart

```python
import numpy as np
import pandas as pd
import kgx

epochs = np.arange(1, 51)
df = pd.DataFrame({
    "epoch": epochs,
    "train_loss": np.exp(-epochs / 14) + 0.05,
    "val_loss": np.exp(-epochs / 16) + 0.11,
})

fig = kgx.line(df, x="epoch", y=["train_loss", "val_loss"], title="Training Curve")
fig.save("loss.png")  # .svg, .png, or .pdf; renders inline in Jupyter automatically
```

## Development

```sh
cd bindings/python
uv venv --python 3.12
uv pip install maturin pytest numpy pandas
uv run maturin develop
uv run pytest
```
