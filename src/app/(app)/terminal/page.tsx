import type { Metadata } from "next";
import { Terminal } from "./Terminal";
export const metadata: Metadata = { title: "Records terminal" };
export default function Page() {
  return <Terminal />;
}
