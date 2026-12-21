import type { Metadata } from "next";
import { ExplorePage } from "./ExplorePage";
export const metadata: Metadata = { title: "Explore" };
export default function Page() {
  return <ExplorePage />;
}
