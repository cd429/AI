# Reference review

Date: 2026-12-21. The build environment's network allowed only package registries, GitHub and a short list of public data APIs, so the product references below were **not re-browsed during this build**. What is written here comes from the master specification's own descriptions (checked by its author on 2026-12-20) and from general public documentation knowledge. No private, authenticated or paid interface was accessed or replicated, and no marketing claim is treated as a benchmark.

| Reference | What the spec says to learn | Meridian's own design decision | Accessed during build? |
|---|---|---|---|
| Palantir Foundry geospatial docs | Separate object, geometry and time; pluggable layers | Records, events and claims are separate tables; geometry and time carry explicit precision | No (not reachable) |
| Esri ArcGIS AllSource | Map, link chart, timeline and table coordinated on one selection | Selection is shared across map, list, details, timeline and graph via app context | No |
| Dataminr | Event-centric discovery without alert hype | Alerts are deduplicated, explain "why", and never claim certainty | No |
| Maltego Graph | Navigable, explainable relationships | Every graph edge names its evidence record or is marked analyst-made | No |
| Conflictly | Map-first workspace, right-click menu, playback, source visibility | Context menu by right-click, long-press and Shift+F10 with parity; time bins filter the map | No |
| World Monitor (GitHub) | Transparent feed catalog, fallback and error states | Source registry with explicit states (Needs approval, Needs key, Degraded, Rate limited…) | No; nothing copied |
| ACLED codebook | Time/location coding with uncertainty | Time precision and location type enums with original text kept | No |
| Factal, Seerist, Liveuamap | Source-linked chronological updates, human review, geographic discovery | Version history per record, owner review step on reports | No; no data reused |
| MapLibre GL JS | Globe rendering, accessible controls | Used directly (BSD-3-Clause), version 6.23 with `projection: globe` | Package docs via npm |
| CesiumJS, deck.gl | Optional high-precision 3D / GPU layers | Not used; MapLibre covers current needs | No |
| NASA GIBS | Dated imagery, labelled acquisition time | Registered as a source needing approval; not enabled | Registry entry only |

Influence vs implementation: all Meridian code, styling and data were written for this project. Names, visuals and datasets of the references are not reproduced. Recheck these references directly before claiming parity with any of them.
