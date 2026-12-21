# Third-party notices

Direct dependencies with the exact installed version and declared license (read from each package in node_modules on 2026-12-21). Transitive dependencies are pinned in pnpm-lock.yaml.

| Package | Version | License | Scope |
|---|---|---|---|
| d3-geo | 3.1.2 | ISC | runtime |
| fast-xml-parser | 5.12.1 | MIT | runtime |
| lucide-react | 1.94.0 | ISC | runtime |
| maplibre-gl | 6.23.0 | BSD-3-Clause | runtime |
| next | 16.5.3 | MIT | runtime |
| pdfkit | 0.21.0 | MIT | runtime |
| pg | 8.23.1 | MIT | runtime |
| react | 19.3.1 | MIT | runtime |
| react-dom | 19.3.1 | MIT | runtime |
| sanitize-html | 2.19.0 | MIT | runtime |
| zod | 4.6.7 | MIT | runtime |
| @axe-core/playwright | 4.14.1 | MPL-2.0 | dev |
| @eslint/eslintrc | 3.3.7 | MIT | dev |
| @playwright/test | 1.66.1 | Apache-2.0 | dev |
| @types/d3-geo | 3.1.1 | MIT | dev |
| @types/node | 22.20.8 | MIT | dev |
| @types/pdfkit | 0.17.7 | MIT | dev |
| @types/pg | 8.23.1 | MIT | dev |
| @types/react | 19.3.4 | MIT | dev |
| @types/react-dom | 19.3.0 | MIT | dev |
| @types/sanitize-html | 2.16.2 | MIT | dev |
| eslint | 9.39.5 | MIT | dev |
| eslint-config-next | 16.5.3 | MIT | dev |
| tsx | 4.23.16 | MIT | dev |
| typescript | 5.9.3 | Apache-2.0 | dev |
| vitest | 5.1.2 | MIT | dev |

## Data and assets

| Asset | Source | License |
|---|---|---|
| public/geo/*.geojson (land, countries, places) | Natural Earth 1:110m / 1:50m | Public domain |
| public/glyphs/* (map label glyphs) | Generated for MapLibre from Noto Sans | SIL Open Font License 1.1 |
| MapLibre GL JS worker (copied to public/vendor at build) | maplibre-gl | BSD-3-Clause |
| Harbor County scenario (db/fixtures) | Written for this project; fictional | Project-owned |
| Supabase Root 2021 CA (src/lib/certs) | Public certificate published by Supabase | Public certificate, no restrictions |

Optional OpenFreeMap street style (off by default) is © OpenMapTiles, © OpenStreetMap contributors (ODbL); attribution is shown on the map when enabled.
