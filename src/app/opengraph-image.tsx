import { ImageResponse } from "next/og";
import { brand } from "@/config/brand";

export const alt = `${brand.name} — ${brand.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OgImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 80, background: "#f7f8fa", color: "#111827" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 30, letterSpacing: 6, fontWeight: 600 }}>
          <div style={{ width: 52, height: 52, borderRadius: 12, background: "#4f46e5", display: "flex", alignItems: "center", justifyContent: "center", color: "white", fontSize: 30, letterSpacing: 0 }}>N</div>
          {brand.name}
        </div>
        <div style={{ marginTop: 48, fontSize: 68, fontWeight: 600, lineHeight: 1.1, maxWidth: 950 }}>{brand.tagline}</div>
        <div style={{ marginTop: 24, fontSize: 30, color: "#4b5563", maxWidth: 950 }}>Understand, monitor, maintain and recover every software application you build with AI.</div>
      </div>
    ),
    size,
  );
}
