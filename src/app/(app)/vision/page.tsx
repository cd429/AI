import type { Metadata } from "next";
import { Suspense } from "react";
import { Vision } from "./Vision";
export const metadata: Metadata = { title: "Vision" };
export default function Page() {
  return (
    <Suspense>
      <Vision />
    </Suspense>
  );
}
