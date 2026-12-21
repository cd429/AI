import type { Metadata } from "next";
import { Suspense } from "react";
import { TimelinePage } from "./TimelinePage";
export const metadata: Metadata = { title: "Timeline" };
export default function Page() {
  return <Suspense><TimelinePage /></Suspense>;
}
