import type { Metadata } from "next";
import { RecordPage } from "./RecordPage";
export const metadata: Metadata = { title: "Source record" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RecordPage id={id} />;
}
