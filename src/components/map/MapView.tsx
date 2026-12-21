"use client";
import { useEffect, useRef, useState } from "react";
import type { Map as MLMap, GeoJSONSource, MapMouseEvent } from "maplibre-gl";
import { HARBOR_ISLAND, PLACES } from "../../../db/fixtures/harbor-county";

export interface MapEvent {
  id: string;
  title: string;
  state: string;
  event_type: string;
  location_type: string;
  geometry: GeoJSON.Geometry | null;
  anchor: GeoJSON.Point | null;
  has_official?: boolean | null;
}
export interface MapApi {
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
  flyTo: (center: [number, number], zoom?: number) => void;
}
export interface ContextTarget {
  x: number;
  y: number;
  lngLat: [number, number] | null;
  eventId: string | null;
  eventTitle: string | null;
}

const STATE_COLOR: Record<string, string> = {
  corroborated: "#71ab8a",
  reported: "#8faea9",
  disputed: "#c9a56f",
  unverified: "#c9a56f",
  corrected: "#9caebb",
  retracted: "#c97676",
};

function eventsToGeo(events: MapEvent[]) {
  const points: GeoJSON.Feature[] = [];
  const areas: GeoJSON.Feature[] = [];
  for (const e of events) {
    if (!e.anchor) continue;
    const [lon, lat] = e.anchor.coordinates as [number, number];
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const props = { id: e.id, title: e.title, state: e.state, color: STATE_COLOR[e.state] ?? "#8c939a", approx: e.location_type !== "point" ? 1 : 0, official: e.has_official ? 1 : 0 };
    points.push({ type: "Feature", properties: props, geometry: e.anchor });
    if (e.geometry && (e.geometry.type === "Polygon" || e.geometry.type === "MultiPolygon")) areas.push({ type: "Feature", properties: props, geometry: e.geometry });
  }
  return { points: { type: "FeatureCollection" as const, features: points }, areas: { type: "FeatureCollection" as const, features: areas } };
}

export function MapView({
  events,
  selectedId,
  onSelect,
  onContext,
  initial,
  fitBbox,
  scenario,
  layers,
  onMove,
  label = "Map of events",
  apiRef,
}: {
  events: MapEvent[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onContext?: (t: ContextTarget) => void;
  initial: { center: [number, number]; zoom: number };
  fitBbox?: [number, number, number, number] | null;
  scenario: boolean;
  layers?: { areas: boolean; labels: boolean; borders: boolean };
  onMove?: (bbox: [number, number, number, number], center: [number, number], zoom: number) => void;
  label?: string;
  apiRef?: React.MutableRefObject<MapApi | null>;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const startZoomRef = useRef<number | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const cb = useRef({ onSelect, onContext, onMove });
  useEffect(() => {
    cb.current = { onSelect, onContext, onMove };
  });

  useEffect(() => {
    let disposed = false;
    let map: MLMap | null = null;
    (async () => {
      try {
        const ml = await import("maplibre-gl");
        ml.setWorkerUrl(`${location.origin}/vendor/maplibre/maplibre-gl-worker.mjs`);
        if (disposed || !el.current) return;
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";
        const css = getComputedStyle(document.documentElement);
        const v = (n: string, d: string) => css.getPropertyValue(n).trim() || d;
        // A world view fills the canvas: globe diameter ≈ 512·2^z/π px, so size the start zoom to ~92% of the shorter side.
        const box = el.current.getBoundingClientRect();
        const worldZoom = Math.max(initial.zoom, Math.log2((0.92 * Math.max(320, Math.min(box.width, box.height)) * Math.PI) / 512));
        const startZoom = initial.zoom < 3 ? worldZoom : initial.zoom;
        startZoomRef.current = startZoom;
        map = new ml.Map({
          container: el.current,
          center: initial.center,
          zoom: startZoom,
          attributionControl: { compact: true, customAttribution: "Natural Earth (public domain)" },
          fadeDuration: reduce ? 0 : 200,
          maxPitch: 0,
          dragRotate: false,
          style: {
            version: 8,
            projection: { type: "globe" },
            glyphs: `${location.origin}/glyphs/{fontstack}/{range}.pbf`,
            sources: {
              countries: { type: "geojson", data: "/geo/countries-50m.geojson" },
              places: { type: "geojson", data: "/geo/places-110m.geojson" },
              // One point per country (Natural Earth LABEL_X/Y). Labelling the polygon source repeated names per tile and island.
              countryLabels: { type: "geojson", data: "/geo/country-labels.geojson" },
              scenario: {
                type: "geojson",
                data: {
                  type: "FeatureCollection",
                  features: scenario
                    ? [
                        { type: "Feature", properties: { name: "Harbor Island (fictional)" }, geometry: HARBOR_ISLAND as GeoJSON.Polygon },
                        { type: "Feature", properties: { name: "Harbor Town (fictional)" }, geometry: { type: "Point", coordinates: PLACES.harborTown } },
                      ]
                    : [],
                },
              },
              areas: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
              events: { type: "geojson", data: { type: "FeatureCollection", features: [] }, cluster: true, clusterRadius: 38, clusterMaxZoom: 9 },
            },
            layers: [
              { id: "bg", type: "background", paint: { "background-color": v("--ocean", "#15171a") } },
              { id: "land", type: "fill", source: "countries", paint: { "fill-color": v("--land", "#2b2e32"), "fill-opacity": 0.92 } },
              { id: "borders", type: "line", source: "countries", paint: { "line-color": v("--coast", "#6e767e"), "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.4, 6, 1.1], "line-opacity": 0.7 } },
              { id: "scn-land", type: "fill", source: "scenario", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": v("--land", "#2b2e32"), "fill-opacity": 1 } },
              { id: "scn-coast", type: "line", source: "scenario", filter: ["==", ["geometry-type"], "Polygon"], paint: { "line-color": v("--coast", "#6e767e"), "line-width": 1.4 } },
              { id: "area-fill", type: "fill", source: "areas", paint: { "fill-color": ["get", "color"], "fill-opacity": ["case", ["boolean", ["feature-state", "sel"], false], 0.32, 0.14] } },
              { id: "area-line", type: "line", source: "areas", paint: { "line-color": ["get", "color"], "line-width": 1.4, "line-dasharray": [2, 2] } },
              {
                id: "place-labels", type: "symbol", source: "places", minzoom: 2.5,
                layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 11.5, "text-max-width": 8 },
                paint: { "text-color": v("--text-2", "#b5b9bd"), "text-halo-color": v("--bg", "#111214"), "text-halo-width": 1.3 },
              },
              {
                id: "country-labels", type: "symbol", source: "countryLabels", maxzoom: 5,
                layout: { "text-field": ["get", "NAME"], "text-font": ["Noto Sans Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], 1, 10, 4, 13], "symbol-sort-key": ["get", "MIN_LABEL"], "text-max-width": 7 },
                paint: { "text-color": v("--text-3", "#8c939a"), "text-halo-color": v("--bg", "#111214"), "text-halo-width": 1.2 },
              },
              {
                id: "scn-labels", type: "symbol", source: "scenario", minzoom: 6,
                layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 12.5, "text-offset": [0, 1.2] },
                paint: { "text-color": v("--amber", "#c9a56f"), "text-halo-color": v("--bg", "#111214"), "text-halo-width": 1.4 },
              },
              { id: "clusters", type: "circle", source: "events", filter: ["has", "point_count"], paint: { "circle-color": v("--elevated", "#26292c"), "circle-stroke-color": v("--cyan", "#8faea9"), "circle-stroke-width": 2, "circle-radius": ["step", ["get", "point_count"], 15, 10, 19, 50, 24] } },
              { id: "cluster-count", type: "symbol", source: "events", filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 12 }, paint: { "text-color": v("--text", "#f2f3f4") } },
              {
                id: "pts-halo", type: "circle", source: "events", filter: ["!", ["has", "point_count"]],
                paint: { "circle-radius": ["case", ["boolean", ["feature-state", "sel"], false], 15, 0], "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": v("--text", "#f2f3f4"), "circle-stroke-width": 2 },
              },
              {
                id: "pts", type: "circle", source: "events", filter: ["!", ["has", "point_count"]],
                paint: {
                  "circle-radius": ["case", ["==", ["get", "approx"], 1], 7, 8],
                  "circle-color": ["get", "color"],
                  "circle-stroke-color": v("--bg", "#111214"),
                  "circle-stroke-width": ["case", ["==", ["get", "official"], 1], 3, 1.5],
                  "circle-opacity": ["case", ["==", ["get", "state"], "retracted"], 0.45, 1],
                },
              },
            ],
          },
        });
        mapRef.current = map;
        if (apiRef)
          apiRef.current = {
            zoomIn: () => map!.zoomIn({ duration: reduce ? 0 : 250 }),
            zoomOut: () => map!.zoomOut({ duration: reduce ? 0 : 250 }),
            reset: () => map!.easeTo({ center: initial.center, zoom: startZoomRef.current ?? initial.zoom, duration: reduce ? 0 : 600 }),
            flyTo: (center, zoom) => map!.easeTo({ center, zoom: zoom ?? Math.max(map!.getZoom(), 8), duration: reduce ? 0 : 700 }),
          };
        map.on("error", (e) => console.warn("[map]", String((e as unknown as { error?: { message?: string } }).error?.message ?? "error")));
        map.on("load", () => {
          if (disposed) return;
          setReady(true);
        });
        const pick = (e: MapMouseEvent) => map!.queryRenderedFeatures(e.point, { layers: ["pts", "clusters", "area-fill"] });
        map.on("click", (e) => {
          const f = pick(e)[0];
          if (!f) return cb.current.onSelect(null);
          if (f.layer.id === "clusters") {
            const src = map!.getSource("events") as GeoJSONSource;
            void src.getClusterExpansionZoom(f.properties.cluster_id as number).then((z) => map!.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: z, duration: reduce ? 0 : 500 }));
            return;
          }
          cb.current.onSelect(String(f.properties.id));
        });
        const ctx = (point: { x: number; y: number }, ll: { lng: number; lat: number } | null) => {
          if (!cb.current.onContext) return;
          const feats = map!.queryRenderedFeatures([point.x, point.y], { layers: ["pts", "area-fill"] });
          const f = feats[0];
          const rect = el.current!.getBoundingClientRect();
          // Reject sky/off-globe unprojection.
          const valid = ll && Number.isFinite(ll.lng) && Number.isFinite(ll.lat) && Math.abs(ll.lat) <= 90;
          cb.current.onContext({ x: rect.left + point.x, y: rect.top + point.y, lngLat: valid ? [Number(ll!.lng.toFixed(4)), Number(ll!.lat.toFixed(4))] : null, eventId: f ? String(f.properties.id) : null, eventTitle: f ? String(f.properties.title) : null });
        };
        map.on("contextmenu", (e) => {
          e.preventDefault();
          ctx(e.point, e.lngLat);
        });
        // Touch long-press → same menu
        let lp: ReturnType<typeof setTimeout> | null = null;
        map.on("touchstart", (e) => {
          if (e.points.length !== 1) return;
          lp = setTimeout(() => ctx(e.point, e.lngLat), 550);
        });
        const cancel = () => lp && clearTimeout(lp);
        map.on("touchend", cancel);
        map.on("touchmove", cancel);
        map.on("mousemove", (e) => {
          map!.getCanvas().style.cursor = pick(e).length ? "pointer" : "";
        });
        map.on("moveend", () => {
          const b = map!.getBounds();
          const c = map!.getCenter();
          cb.current.onMove?.([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], [c.lng, c.lat], map!.getZoom());
        });
        // Keyboard: Shift+F10 / ContextMenu key opens the menu at the map center.
        map.getCanvas().addEventListener("keydown", (ev) => {
          if ((ev.shiftKey && ev.key === "F10") || ev.key === "ContextMenu") {
            ev.preventDefault();
            const c = map!.getCanvas();
            const p = { x: c.clientWidth / 2, y: c.clientHeight / 2 };
            ctx(p, map!.unproject([p.x, p.y]));
          }
        });
        map.getCanvas().setAttribute("aria-label", `${label}. Arrow keys pan, plus and minus zoom. Shift+F10 opens actions for the map center. The event list beside the map has the same items.`);
      } catch (e) {
        setFailed((e as Error).message || "Map failed to start");
      }
    })();
    return () => {
      disposed = true;
      map?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Data
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const g = eventsToGeo(events);
    (map.getSource("events") as GeoJSONSource | undefined)?.setData(g.points);
    (map.getSource("areas") as GeoJSONSource | undefined)?.setData(g.areas);
  }, [events, ready]);

  // Selection highlight (feature-state needs ids; use promoteId-less approach via filter on halo)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.setPaintProperty("pts-halo", "circle-radius", ["case", ["==", ["get", "id"], selectedId ?? ""], 14, 0]);
    map.setPaintProperty("area-fill", "fill-opacity", ["case", ["==", ["get", "id"], selectedId ?? ""], 0.32, 0.12]);
  }, [selectedId, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !layers) return;
    map.setLayoutProperty("area-fill", "visibility", layers.areas ? "visible" : "none");
    map.setLayoutProperty("area-line", "visibility", layers.areas ? "visible" : "none");
    for (const id of ["place-labels", "country-labels", "scn-labels"]) map.setLayoutProperty(id, "visibility", layers.labels ? "visible" : "none");
    map.setLayoutProperty("borders", "visibility", layers.borders ? "visible" : "none");
  }, [layers, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !fitBbox) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    map.fitBounds([[fitBbox[0], fitBbox[1]], [fitBbox[2], fitBbox[3]]], { padding: 60, duration: reduce ? 0 : 900, maxZoom: 10 });
  }, [fitBbox, ready]);

  return (
    <>
      <div ref={el} className="map" data-testid="map" />
      {failed && (
        <div className="notice err" style={{ position: "absolute", top: 70, left: 12, zIndex: 6, maxWidth: 420 }} role="alert">
          The map could not start ({failed}). Use the event list; every map item is listed there.
        </div>
      )}
    </>
  );
}

