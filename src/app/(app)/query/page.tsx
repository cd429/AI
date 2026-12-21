import type { Metadata } from "next";
import { QueryWorkstation } from "@/components/query/QueryWorkstation";
export const metadata: Metadata = { title: "Query" };
export default function Page() {
  return <QueryWorkstation />;
}
