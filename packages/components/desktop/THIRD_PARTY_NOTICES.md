# Third-Party Notices (`@kgx/desktop`)

## NASA Scientific Visualization Studio — CGI Moon Kit (ID 4720)

- **Used in:** `src/programs/weather/moon.tsx` (`NASA_MOON_DATA_URL`, orthographic 256×256 projection of the lunar near side derived from `lroc_color_poles_1k.jpg` and `ldem_3_8bit.jpg`).
- **Source:** NASA's Scientific Visualization Studio, Ernie Wright — Lunar Reconnaissance Orbiter Camera (LROC) & Lunar Orbiter Laser Altimeter (LOLA), <https://svs.gsfc.nasa.gov/4720>.
- **Licence:** Public Domain (work of the United States Federal Government, 17 U.S.C. § 105; NASA Media Usage Guidelines).

## PDF.js (`pdfjs-dist`)

- **Used in:** `src/programs/viewer/pdf/paper.ts` (reads and draws the pages of PDF documents, as an npm dependency; none of its code is copied here).
- **Source:** Mozilla Foundation and contributors, <https://mozilla.github.io/pdf.js/>.
- **Licence:** Apache-2.0.

## Esri World Dark Gray Canvas & OpenStreetMap (Runtime Map Tiles)

- **Used in:** `src/programs/weather/tiles.ts` (keyless dark-theme regional map tiles + place-name reference overlays fetched at runtime for Weather Radar, Wind Map, and Thermal Map, with offline procedural fallback).
- **Sources:** Esri ArcGIS World Dark Gray Canvas (`World_Dark_Gray_Base` & `World_Dark_Gray_Reference`, <https://www.esri.com>) and OpenStreetMap (<https://www.openstreetmap.org/copyright>).
- **Licence:** Basemap imagery © Esri, HERE, Garmin, FAO, NOAA, USGS; fallback map data © OpenStreetMap contributors (ODbL 1.0).

## Natural Earth — 1:110m Physical Land Vectors

- **Used in:** `src/programs/clock/world-map-data.ts` (delta-encoded world land coastlines rendered on the World Clock solar day/night map).
- **Source:** Natural Earth (`ne_110m_land`), <https://www.naturalearthdata.com/>.
- **Licence:** Public Domain.

## cldr-core

Regional measurement systems, calendars, currencies and time conventions in `src/locale`.

```text
UNICODE LICENSE V3

COPYRIGHT AND PERMISSION NOTICE

Copyright © 2004-2026 Unicode, Inc.

NOTICE TO USER: Carefully read the following legal agreement. BY
DOWNLOADING, INSTALLING, COPYING OR OTHERWISE USING DATA FILES, AND/OR
SOFTWARE, YOU UNEQUIVOCALLY ACCEPT, AND AGREE TO BE BOUND BY, ALL OF THE
TERMS AND CONDITIONS OF THIS AGREEMENT. IF YOU DO NOT AGREE, DO NOT
DOWNLOAD, INSTALL, COPY, DISTRIBUTE OR USE THE DATA FILES OR SOFTWARE.

Permission is hereby granted, free of charge, to any person obtaining a
copy of data files and any associated documentation (the "Data Files") or
software and any associated documentation (the "Software") to deal in the
Data Files or Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, and/or sell
copies of the Data Files or Software, and to permit persons to whom the
Data Files or Software are furnished to do so, provided that either (a)
this copyright and permission notice appear with all copies of the Data
Files or Software, or (b) this copyright and permission notice appear in
associated Documentation.

THE DATA FILES AND SOFTWARE ARE PROVIDED "AS IS", WITHOUT WARRANTY OF ANY
KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF
THIRD PARTY RIGHTS.

IN NO EVENT SHALL THE COPYRIGHT HOLDER OR HOLDERS INCLUDED IN THIS NOTICE
BE LIABLE FOR ANY CLAIM, OR ANY SPECIAL INDIRECT OR CONSEQUENTIAL DAMAGES,
OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS,
WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,
ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THE DATA
FILES OR SOFTWARE.

Except as contained in this notice, the name of a copyright holder shall
not be used in advertising or otherwise to promote the sale, use or other
dealings in these Data Files or Software without prior written
authorization of the copyright holder.

SPDX-License-Identifier: Unicode-3.0
```

## moment-timezone

IANA time zone rules in `src/locale`.

```text
The MIT License (MIT)

Copyright (c) JS Foundation and other contributors

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```
