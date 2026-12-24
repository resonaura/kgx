# Notices of @kgx/icons

The engine, its C++ worker and the cache are the work of Andrii Vynohradov. They were written for
YuzuOS (a GNOME Shell extension) and Haus, both published by the author under the GPL, and are
published here by the same author under Apache-2.0. No file comes from Kiwi Menu, Dash to Dock,
Blur my Shell or another project.

## Provenance of the algorithm

The engine was written to give the pictures that macOS gives for the same source images. Its
behaviour was studied on a running system. The package has no code, artwork, icon or mask of
Apple. It does have tables of numbers:

| Table                    | Origin                                                             |
| ------------------------ | ------------------------------------------------------------------ |
| `chi2-table.ts`          | the chi-squared distribution with 3 degrees of freedom, a formula  |
| `transfer-table.ts`      | the sRGB transfer function in half floats, a formula               |
| `ICON_CUBIC_WEIGHTS`     | weights of a cubic filter, a formula                               |
| `ICON_DISTANCE_LUT_BITS` | coverage and slope of an edge through a pixel, geometry            |
| `ICON_DITHER_NOISE_RGB`  | the fixed noise that the renderer of macOS dithers with, a reading |

`ICON_DITHER_NOISE_RGB` is the one table that no formula gives. The owner has to decide about it
before the package is published (publication gates in `PLAN.md`); noise of our own would change
single steps of a channel, and the fixtures with it.
