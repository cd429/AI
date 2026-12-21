import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PlaceIndexEntry } from "./parse";
import { SCENARIO } from "../../../db/fixtures/harbor-county";

let cache: PlaceIndexEntry[] | null = null;

function bboxOf(coords: unknown, acc: [number, number, number, number]) {
  if (Array.isArray(coords) && typeof coords[0] === "number") {
    const [x, y] = coords as [number, number];
    acc[0] = Math.min(acc[0], x);
    acc[1] = Math.min(acc[1], y);
    acc[2] = Math.max(acc[2], x);
    acc[3] = Math.max(acc[3], y);
  } else if (Array.isArray(coords)) for (const c of coords) bboxOf(c, acc);
}

/** Public geographic units only (Natural Earth countries + the fictional scenario county). */
export function placeIndex(mode: "demo" | "public-research"): PlaceIndexEntry[] {
  if (!cache) {
    const gj = JSON.parse(readFileSync(join(process.cwd(), "public/geo/countries-50m.geojson"), "utf8")) as { features: { properties: { NAME: string }; geometry: { coordinates: unknown } }[] };
    cache = gj.features.map((f) => {
      const acc: [number, number, number, number] = [180, 90, -180, -90];
      bboxOf(f.geometry.coordinates, acc);
      const name = f.properties.NAME;
      const aliases = [name.toLowerCase()];
      if (name === "United States of America") aliases.push("united states", "usa", "u.s.");
      if (name === "United Kingdom") aliases.push("uk", "britain");
      return { label: name, aliases, bbox: acc };
    });
  }
  const scenario: PlaceIndexEntry = { label: "Harbor County (fictional)", aliases: ["harbor county", "seawall road", "south shore"], bbox: SCENARIO.bbox };
  return mode === "demo" ? [scenario, ...cache] : cache;
}
