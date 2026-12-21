import type { Metadata, Viewport } from "next";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "NEXAVRYN", template: "%s · NEXAVRYN" },
  description: "A map-centered research workspace that shows what sources say, what is corroborated, and what is still unknown.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#111214", width: "device-width", initialScale: 1, viewportFit: "cover" };

// Theme/motion are the only values kept in browser storage (no evidence, no tokens).
const prefScript = `try{var t=localStorage.getItem('meridian.theme');if(t)document.documentElement.dataset.theme=t;var m=localStorage.getItem('meridian.motion');if(m)document.documentElement.dataset.motion=m;}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: prefScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
