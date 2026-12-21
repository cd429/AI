import { geoArea, geoGraticule10, geoOrthographic, geoPath, geoInterpolate } from "d3-geo";
import { HARBOR_ISLAND, PLACES, SOUTH_SHORE_ADVISORY_AREA } from "../../../db/fixtures/harbor-county";

export type Land = GeoJSON.FeatureCollection;

/** d3-geo wants clockwise exterior rings (RFC 7946 is the opposite). Reverse any polygon that covers more than a hemisphere. */
function rewindPolygon(coords: GeoJSON.Position[][]): GeoJSON.Position[][] {
  const area = geoArea({ type: "Polygon", coordinates: coords });
  return area > 2 * Math.PI ? coords.map((r) => [...r].reverse()) : coords;
}
export function rewind<T extends GeoJSON.Geometry>(g: T): T {
  if (g.type === "Polygon") return { ...g, coordinates: rewindPolygon(g.coordinates) };
  if (g.type === "MultiPolygon") return { ...g, coordinates: g.coordinates.map(rewindPolygon) };
  return g;
}
export function rewindLand(fc: Land): Land {
  return { ...fc, features: fc.features.map((f) => ({ ...f, geometry: f.geometry ? rewind(f.geometry) : f.geometry })) };
}
const ISLAND = rewind(HARBOR_ISLAND as GeoJSON.Polygon);
const ADVISORY = rewind(SOUTH_SHORE_ADVISORY_AREA as GeoJSON.Polygon);
export const HARBOR: [number, number] = [-71.82, 31.4];
const START: [number, number] = [-30, 18];

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const MARKERS = [
  { key: "official", at: PLACES.seawallPier, label: "Official closure notice", color: "#62D9E8", ring: true, from: 1.15 },
  { key: "syndicated", at: [-71.835, 31.2] as [number, number], label: "News story (2 copies, counted once)", color: "#C2B0F4", ring: false, from: 1.35 },
  { key: "bayside", at: PLACES.baysideReport, label: "Independent report: one lane open", color: "#C2B0F4", ring: false, from: 1.55 },
  { key: "lead", at: PLACES.seawallApprox, label: "Unverified community post", color: "#F1C477", ring: false, from: 1.75 },
];

/** One normalized progress value (0..4) drives the whole camera. */
export function camera(p: number, w: number, h: number) {
  const base = Math.min(w, h) * 0.42;
  const t0 = ease(clamp(p / 1));
  const t1 = ease(clamp((p - 1) / 1));
  const t3 = ease(clamp((p - 3) / 1));
  const center = geoInterpolate(START, HARBOR)(t0);
  let scale = lerp(base, base * 4, t0);
  scale = lerp(scale, base * 95, t1);
  scale = lerp(scale, base * 55, t3);
  return { center, scale };
}

export function drawGlobe(ctx: CanvasRenderingContext2D, land: Land | null, p: number, w: number, h: number, colors: Record<string, string>, opts: { offsetX?: number } = {}) {
  const { center, scale } = camera(p, w, h);
  const proj = geoOrthographic().rotate([-center[0], -center[1]]).scale(scale).translate([w / 2 + (opts.offsetX ?? 0), h / 2]).clipAngle(90);
  const path = geoPath(proj, ctx);
  ctx.clearRect(0, 0, w, h);
  // sphere + subtle rim light
  ctx.beginPath();
  path({ type: "Sphere" });
  const [cx, cy] = proj.translate();
  const g = ctx.createRadialGradient(cx - scale * 0.3, cy - scale * 0.35, scale * 0.1, cx, cy, scale);
  g.addColorStop(0, colors.oceanHi!);
  g.addColorStop(1, colors.ocean!);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = colors.rim!;
  ctx.stroke();
  // graticule fades out as we descend
  const gAlpha = clamp(1 - (p - 0.8) * 1.5, 0, 0.35);
  if (gAlpha > 0) {
    ctx.beginPath();
    path(geoGraticule10());
    ctx.strokeStyle = colors.grid!;
    ctx.globalAlpha = gAlpha;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  if (land) {
    ctx.beginPath();
    path(land);
    ctx.fillStyle = colors.land!;
    ctx.fill();
    ctx.strokeStyle = colors.coast!;
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }
  // Fictional island: always drawn, labeled as fictional.
  ctx.beginPath();
  path(ISLAND);
  ctx.fillStyle = colors.land!;
  ctx.fill();
  ctx.strokeStyle = p > 0.6 ? colors.amber! : colors.coast!;
  ctx.lineWidth = p > 0.6 ? 1.6 : 0.8;
  ctx.stroke();
  if (p > 1.05) {
    ctx.beginPath();
    path(ADVISORY);
    ctx.globalAlpha = clamp((p - 1.05) * 3, 0, 1) * 0.25;
    ctx.fillStyle = colors.cyan!;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (p > 0.5 && p < 1.4) {
    const pt = proj(HARBOR);
    if (pt) {
      ctx.globalAlpha = clamp((p - 0.5) * 3, 0, 1) * clamp((1.4 - p) * 3, 0, 1);
      ctx.fillStyle = colors.amber!;
      ctx.font = "600 13px system-ui, sans-serif";
      ctx.fillText("Harbor County (fictional)", pt[0] + 12, pt[1] - 12);
      ctx.globalAlpha = 1;
    }
  }
  for (const m of MARKERS) {
    if (p < m.from) continue;
    const a = clamp((p - m.from) * 4, 0, 1);
    const pt = proj(m.at);
    if (!pt) continue;
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(pt[0], pt[1], m.key === "lead" ? 6 : 7, 0, Math.PI * 2);
    ctx.fillStyle = m.color;
    ctx.fill();
    ctx.lineWidth = m.ring ? 3.5 : 1.5;
    ctx.strokeStyle = colors.bg!;
    ctx.stroke();
    if (m.key === "lead") {
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(pt[0], pt[1], 16, 0, Math.PI * 2);
      ctx.strokeStyle = colors.amber!;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (p > 1.9 && p < 3.2) {
      ctx.fillStyle = colors.text!;
      ctx.font = "12.5px system-ui, sans-serif";
      ctx.fillText(m.label, pt[0] + 12, pt[1] + 4);
    }
    ctx.globalAlpha = 1;
  }
}

export function readColors(): Record<string, string> {
  const css = getComputedStyle(document.documentElement);
  const v = (n: string, d: string) => css.getPropertyValue(n).trim() || d;
  return { ocean: v("--ocean", "#0C2336"), oceanHi: "#14334b", land: v("--land", "#304C5F"), coast: v("--coast", "#7196AA"), grid: v("--coast", "#7196AA"), rim: "#2a5670", cyan: v("--cyan", "#62D9E8"), amber: v("--amber", "#F1C477"), text: v("--text", "#EFF7FA"), bg: v("--bg", "#080F19") };
}
