# SPDX-License-Identifier: Apache-2.0
"""KazumiGX for Python: Mizu-themed plotting and native GPU desktop UI toolkit."""

from . import plot, themes, ui
from .plot import (
    Figure,
    Stream,
    area,
    bar,
    box,
    heatmap,
    hist,
    line,
    register_font,
    scatter,
    sparkline,
)
from .themes import Theme, ThemeColor
from .ui import (
    Badge,
    Button,
    Card,
    ChartView,
    Heading,
    HStack,
    Metric,
    Node,
    Spacer,
    Text,
    VStack,
    Window,
)

__version__ = "0.1.0a0"

__all__ = [
    "__version__",
    "plot",
    "themes",
    "ui",
    "Theme",
    "ThemeColor",
    "Figure",
    "Stream",
    "register_font",
    "line",
    "area",
    "bar",
    "scatter",
    "hist",
    "box",
    "heatmap",
    "sparkline",
    "Node",
    "VStack",
    "HStack",
    "Spacer",
    "Card",
    "Heading",
    "Text",
    "Badge",
    "Metric",
    "Button",
    "ChartView",
    "Window",
]
