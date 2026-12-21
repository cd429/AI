# Sources

Generated from `src/modules/sources/registry.ts` (the single source of truth the app and the Sources page read). 36 entries. "Probe" is what actually happened when the adapter was exercised during the build on 2026-12-21; it is not a promise of current availability.

| ID | Name | Tier | Category | Access | Review | Cadence | Probe result |
|---|---|---|---|---|---|---|---|
| fx-weather-office | Harbor Coastal Weather Office (fictional) | fixture | weather | fixture | reviewed (2026-12-21) | 0 min | Local fixture (no network). |
| fx-transport | Harbor County Transport Office (fictional) | fixture | advisory | fixture | reviewed (2026-12-21) | 0 min | Local fixture (no network). |
| fx-harbor-ledger | The Harbor Ledger (fictional newspaper) | fixture | news | fixture | reviewed (2026-12-21) | 0 min | Local fixture (no network). |
| fx-coastline-wire | Coastline Wire (fictional syndicator) | fixture | news | fixture | reviewed (2026-12-21) | 0 min | Local fixture (no network). |
| fx-bayside-courier | Bayside Courier (fictional newspaper) | fixture | news | fixture | reviewed (2026-12-21) | 0 min | Local fixture (no network). |
| fx-community | Harbor community board (fictional) | fixture | community | fixture | reviewed (2026-12-21) | 0 min | Local fixture (no network). |
| fx-emergency-mgmt | Harbor County Emergency Management (fictional) | fixture | advisory | fixture | reviewed (2026-12-21) | 0 min | Local fixture (no network). |
| fx-parks | Harbor Parks Department (fictional) | fixture | advisory | fixture | reviewed (2026-12-21) | 0 min | Local fixture (no network). |
| fx-harbor-radio | Harbor Radio newsroom (fictional, outage fixture) | fixture | news | fixture | reviewed (2026-12-21) | 0 min | Local fixture (no network). |
| usgs-earthquakes | USGS Earthquake Hazards (M2.5+ past day) | P0 | hazard | open | reviewed (2026-12-21) | 5 min | HTTP 200 GeoJSON, 35 features (2026-12-21 build probe) |
| nws-alerts | NOAA National Weather Service — active alerts | P0 | weather | open | reviewed (2026-12-21) | 5 min | HTTP 200 GeoJSON, 809 active alerts (2026-12-21). Note: `limit` query param rejected with 400. |
| gdacs | GDACS — Global Disaster Alert and Coordination System | P0 | hazard | open | reviewed (2026-12-21) | 15 min | HTTP 200 RSS, 279 items (2026-12-21). Feed declares <copyright>public domain</copyright>. |
| nasa-eonet | NASA EONET — natural event tracker (open events) | P0 | hazard | open | reviewed (2026-12-21) | 60 min | HTTP 200 JSON (content-type rss+xml header but JSON body), 50 events (2026-12-21). |
| cisa-kev | CISA Known Exploited Vulnerabilities catalog | P0 | cyber | open | reviewed (2026-12-21) | 360 min | HTTP 200 JSON, ~2 MB (2026-12-21). |
| nhc-storms | NOAA National Hurricane Center — active storms | P0 | weather | open | reviewed (2026-12-21) | 30 min | HTTP 200 JSON, activeStorms: [] (no active storms on 2026-12-21; off-season). |
| state-travel-advisories | U.S. Department of State — travel advisories | P0 | advisory | open | reviewed (2026-12-21) | 720 min | HTTP 200 JSON, 218 advisories (2026-12-21) from cadataapi.state.gov. |
| who-don | WHO Disease Outbreak News | P0 | health | open | reviewed (2026-12-21) | 360 min | HTTP 200 OData JSON (2026-12-21). |
| noaa-swpc | NOAA Space Weather Prediction Center — alerts | P0 | space-weather | open | reviewed (2026-12-21) | 15 min | HTTP 200 JSON (2026-12-21). |
| emsc-seismic | EMSC Seismic Portal (FDSN event service) | P1 | hazard | open | needs-review (2026-12-21) | 10 min | HTTP 200 JSON (2026-12-21). Redisplay terms not confirmed — metadata/link only. |
| gdelt-doc | GDELT DOC 2.0 article search | P1 | news | open | reviewed (2026-12-21) | 15 min | Connection reset by peer at 2026-12-21 build probe — live availability unverified. |
| nasa-firms | NASA FIRMS active fire detections | P1 | hazard | free-key (FIRMS_MAP_KEY) | needs-review (2026-12-21) | 0 min | Not probed — not runnable in this build. |
| nasa-gibs | NASA GIBS dated imagery layers | P1 | imagery | open | needs-review (2026-12-21) | 0 min | Not probed — not runnable in this build. |
| reliefweb | ReliefWeb (OCHA) reports API | P1 | news | approval (RELIEFWEB_APPNAME) | needs-review (2026-12-21) | 0 min | Not probed — not runnable in this build. |
| openfema | OpenFEMA disaster declarations | P1 | reference | open | needs-review (2026-12-21) | 0 min | Not probed — not runnable in this build. |
| wikipedia | Wikipedia / Wikimedia REST | P1 | reference | open | needs-review (2026-12-21) | 0 min | Not probed — not runnable in this build. |
| mastodon | Mastodon (per-instance public tag timeline) | P1 | community | open | needs-review (2026-12-21) | 0 min | Not probed — not runnable in this build. |
| bluesky | Bluesky public AppView search | P1 | community | approval | needs-review (2026-12-21) | 0 min | Not probed — not runnable in this build. |
| youtube | YouTube Data API | P1 | community | free-key (YOUTUBE_API_KEY) | needs-review (2026-12-21) | 0 min | Not probed — not runnable in this build. |
| x-api | X API recent search | P2 | community | licensed (X_API_BEARER_TOKEN) | needs-review (2026-12-21) | 0 min | Not probed — not runnable in this build. |
| reddit | Reddit Data API | P2 | community | approval | needs-review (2026-12-21) | 0 min | Not probed — not runnable in this build. |
| meta-content-library | Meta Content Library | P2 | community | approval | unsupported (2026-12-21) | 0 min | Not probed — not runnable in this build. |
| tiktok | TikTok Research API | P2 | community | approval | unsupported (2026-12-21) | 0 min | Not probed — not runnable in this build. |
| telegram | Telegram / messaging platforms | P2 | community | none | unsupported (2026-12-21) | 0 min | Not probed — not runnable in this build. |
| acled | ACLED conflict data | P2 | licensed | licensed | needs-review (2026-12-21) | 0 min | Not probed — not runnable in this build. |
| licensed-intel | Licensed intelligence feeds (Dataminr, Factal, Seerist, …) | P2 | licensed | licensed | unsupported (2026-12-21) | 0 min | Not probed — not runnable in this build. |
| searxng | Self-hosted SearXNG (optional web search) | P1 | reference | none | needs-review (2026-12-21) | 0 min | Not probed — not runnable in this build. |

Hosts each adapter may contact are fixed in its manifest (`hosts`) and enforced by the SSRF-guarded HTTP client; no adapter can fetch any other host.
