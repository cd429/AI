import type { Metadata } from "next";
import { GovernancePage } from "./GovernancePage";
export const metadata: Metadata = { title: "Governance" };
export default function Page() {
  return <GovernancePage />;
}
