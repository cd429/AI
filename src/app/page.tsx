import { redirect } from "next/navigation";
import { Home } from "@/components/home/Home";
import { trainingAvailable } from "@/lib/context";
export const dynamic = "force-dynamic";
export default function Page() {
  // With the fictional training workspace off, there is no walkthrough to show: go straight to the live terminal.
  if (!trainingAvailable()) redirect("/terminal");
  return <Home />;
}
