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
