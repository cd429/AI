// Copies the MapLibre worker next to the app so the module worker loads from our own origin (CSP: self only).
import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("public/vendor/maplibre", { recursive: true });
copyFileSync("node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", "public/vendor/maplibre/maplibre-gl-worker.mjs");
console.log("vendored maplibre worker");
