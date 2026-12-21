import type { Metadata } from "next";
import { IntelTerminal } from "@/components/terminal/IntelTerminal";
export const metadata: Metadata = { title: "Terminal" };
export default function Page() {
  return <IntelTerminal />;
}
