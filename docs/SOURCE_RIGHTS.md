# Source rights

Per-source permissions as recorded in the registry. The app enforces these flags (excerpt storage, export, model processing, caching) at ingest and export time. "Basis" records where the permission comes from. Rights must be rechecked before enabling any source; terms change.

| ID | Docs | Terms | Approved use | Excerpt | Cache | Export | Model | Attribution | Basis |
|---|---|---|---|---|---|---|---|---|---|
| fx-weather-office | — | — | Training scenario only. | yes | yes | yes | yes | MERIDIAN synthetic training fixture (fictional) | Generated for this project; fictional. |
| fx-transport | — | — | Training scenario only. | yes | yes | yes | yes | MERIDIAN synthetic training fixture (fictional) | Generated for this project; fictional. |
| fx-harbor-ledger | — | — | Training scenario only. | yes | yes | yes | yes | MERIDIAN synthetic training fixture (fictional) | Generated for this project; fictional. |
| fx-coastline-wire | — | — | Training scenario only. | yes | yes | yes | yes | MERIDIAN synthetic training fixture (fictional) | Generated for this project; fictional. |
| fx-bayside-courier | — | — | Training scenario only. | yes | yes | yes | yes | MERIDIAN synthetic training fixture (fictional) | Generated for this project; fictional. |
| fx-community | — | — | Training scenario only. | yes | yes | yes | yes | MERIDIAN synthetic training fixture (fictional) | Generated for this project; fictional. |
| fx-emergency-mgmt | — | — | Training scenario only. | yes | yes | yes | yes | MERIDIAN synthetic training fixture (fictional) | Generated for this project; fictional. |
| fx-parks | — | — | Training scenario only. | yes | yes | yes | yes | MERIDIAN synthetic training fixture (fictional) | Generated for this project; fictional. |
| fx-harbor-radio | — | — | Training scenario only. | yes | yes | yes | yes | MERIDIAN synthetic training fixture (fictional) | Generated for this project; fictional. |
| usgs-earthquakes | [docs](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php) | [terms](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits) | Public hazard situational awareness; official geometry and times. | yes | yes | yes | yes | U.S. Geological Survey | U.S. federal government work; public domain in the U.S. (17 U.S.C. §105). Attribution retained. |
| nws-alerts | [docs](https://www.weather.gov/documentation/services-web-api) | [terms](https://www.weather.gov/disclaimer) | Official weather alert awareness; never a substitute for official alerting. | yes | yes | yes | yes | NOAA National Weather Service | U.S. federal government work; public domain in the U.S. (17 U.S.C. §105). Attribution retained. |
| gdacs | [docs](https://www.gdacs.org/feed_reference.aspx) | [terms](https://www.gdacs.org/About/termsofuse.aspx) | International hazard context; GDACS alert level semantics preserved, not reinterpreted. | yes | yes | yes | yes | GDACS — Global Disaster Alert and Coordination System | Feed copyright element: public domain; attribution retained per GDACS terms. |
| nasa-eonet | [docs](https://eonet.gsfc.nasa.gov/docs/v3) | [terms](https://www.nasa.gov/nasa-brand-center/images-and-media/) | Natural-event context; geometry is EONET's latest reported point. | yes | yes | yes | yes | NASA Earth Observatory Natural Event Tracker (EONET) | U.S. federal government work; public domain in the U.S. (17 U.S.C. §105). Attribution retained. |
| cisa-kev | [docs](https://www.cisa.gov/known-exploited-vulnerabilities-catalog) | [terms](https://www.cisa.gov/privacy-policy) | Defensive awareness only; no exploit material is fetched or stored. | yes | yes | yes | yes | Cybersecurity and Infrastructure Security Agency | U.S. federal government work; public domain in the U.S. (17 U.S.C. §105). Attribution retained. |
| nhc-storms | [docs](https://www.nhc.noaa.gov/gis/) | [terms](https://www.weather.gov/disclaimer) | Tropical cyclone context. Forecast cone ≠ affected area. | yes | yes | yes | yes | NOAA National Hurricane Center | U.S. federal government work; public domain in the U.S. (17 U.S.C. §105). Attribution retained. |
| state-travel-advisories | [docs](https://travel.state.gov/content/travel/en/traveladvisories/traveladvisories.html) | [terms](https://www.state.gov/copyright-information) | Country-level advisory context; not a risk score. | yes | yes | yes | yes | U.S. Department of State, Bureau of Consular Affairs | U.S. federal government work; public domain in the U.S. (17 U.S.C. §105). Attribution retained. |
| who-don | [docs](https://www.who.int/emergencies/disease-outbreak-news) | [terms](https://www.who.int/about/policies/publishing/copyright) | Aggregate public-health context with link to WHO; short excerpt only. | yes | yes | yes | no | World Health Organization | WHO copyright policy (generally CC BY-NC-SA 3.0 IGO); short excerpt + link; model processing disabled pending owner review. |
| noaa-swpc | [docs](https://www.swpc.noaa.gov/content/data-access) | [terms](https://www.weather.gov/disclaimer) | Space weather context. | yes | yes | yes | yes | NOAA Space Weather Prediction Center | U.S. federal government work; public domain in the U.S. (17 U.S.C. §105). Attribution retained. |
| emsc-seismic | [docs](https://www.seismicportal.eu/fdsn-wsevent.html) | [terms](https://www.emsc-csem.org/about/) | Metadata-only until owner reviews EMSC terms for redisplay. | no | yes | no | no | EMSC-CSEM | Terms not yet reviewed; metadata and link only. |
| gdelt-doc | [docs](https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/) | [terms](https://www.gdeltproject.org/about.html#termsofuse) | Link and metadata discovery only; article text stays with the publisher. | no | yes | yes | no | GDELT Project; article rights belong to each publisher | GDELT terms allow use with attribution; publisher article content not copied. |
| nasa-firms | [docs](https://firms.modaps.eosdis.nasa.gov/api/) | — | Environmental hotspot context. | no | no | no | no |  | Not connected; no data retained. |
| nasa-gibs | [docs](https://nasa-gibs.github.io/gibs-api-docs/access-basics/) | — | Dated environmental imagery. | no | no | no | no |  | Not connected; no data retained. |
| reliefweb | [docs](https://apidoc.reliefweb.int/) | — | Humanitarian context. | no | no | no | no |  | Not connected; no data retained. |
| openfema | [docs](https://www.fema.gov/about/openfema/api) | — | Disaster declaration context. | no | no | no | no |  | Not connected; no data retained. |
| wikipedia | [docs](https://www.mediawiki.org/wiki/API:Main_page) | — | Background reference (labeled as such). | no | no | no | no |  | Not connected; no data retained. |
| mastodon | [docs](https://docs.joinmastodon.org/methods/timelines/) | — | Public topic discovery only. | no | no | no | no |  | Not connected; no data retained. |
| bluesky | [docs](https://docs.bsky.app/docs/advanced-guides/api-directory) | — | Public topic discovery only. | no | no | no | no |  | Not connected; no data retained. |
| youtube | [docs](https://developers.google.com/youtube/data/getting-started) | — | Public topic metadata. | no | no | no | no |  | Not connected; no data retained. |
| x-api | [docs](https://docs.x.com/x-api/posts/search/introduction) | — | Public institutional statements only. | no | no | no | no |  | Not connected; no data retained. |
| reddit | [docs](https://redditinc.com/policies/data-api-terms) | — | Public topic discussion only. | no | no | no | no |  | Not connected; no data retained. |
| meta-content-library | [docs](https://developers.facebook.com/documentation/meta-content-library/get-access) | — | — | no | no | no | no |  | Not connected; no data retained. |
| tiktok | [docs](https://developers.tiktok.com/) | — | — | no | no | no | no |  | Not connected; no data retained. |
| telegram | — | — | — | no | no | no | no |  | Not connected; no data retained. |
| acled | [docs](https://acleddata.com/api-documentation/getting-started) | — | Historical aggregate context. | no | no | no | no |  | Not connected; no data retained. |
| licensed-intel | — | — | — | no | no | no | no |  | Not connected; no data retained. |
| searxng | [docs](https://docs.searxng.org/dev/search_api) | — | Owner-configured engines only. | no | no | no | no |  | Not connected; no data retained. |

Restricted platforms (X, Reddit, Meta Content Library, YouTube) are present only as conditional entries that stay disabled until the owner supplies credentials and confirms the platform's terms allow this use. Nothing behind a login or paywall is scraped.
