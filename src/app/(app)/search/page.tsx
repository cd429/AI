import type { Metadata } from "next";
import { SearchPage } from "./SearchPage";
export const metadata: Metadata = { title: "Search" };
export default function Page() {
  return <SearchPage />;
}
