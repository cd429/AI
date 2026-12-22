import type { Metadata } from "next";
import { CommandCenter } from "../command/CommandCenter";
export const metadata: Metadata = { title: "Dashboard" };
/** Situational-awareness dashboard: the same map workspace as /command (kept as an alias). */
export default function Page() {
  return <CommandCenter />;
}
