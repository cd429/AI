import type { Metadata } from "next";
import { QueryWorkstation } from "@/components/query/QueryWorkstation";
export const metadata: Metadata = { title: "Social" };
export default function Page() {
  return <QueryWorkstation initialType="social" lockType />;
}
