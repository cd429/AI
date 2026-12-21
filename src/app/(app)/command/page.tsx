import type { Metadata } from "next";
import { CommandCenter } from "./CommandCenter";
export const metadata: Metadata = { title: "Command" };
export default function Page() {
  return <CommandCenter />;
}
