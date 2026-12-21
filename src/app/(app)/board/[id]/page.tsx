import type { Metadata } from "next";
import { BoardView } from "./BoardView";
export const metadata: Metadata = { title: "Investigation board" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BoardView id={id} />;
}
