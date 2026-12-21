import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../scripts/migrate";
import { closePool, q1 } from "@/lib/db";
import { seedDemo } from "@/modules/demo/seed";
import { createRun, makePlan } from "@/modules/search/engine";
import { addNote, createBoardFromRun, getBoard, pinRecords, updateBoard, updateEdge } from "@/modules/boards/service";
import { getResults } from "@/modules/search/engine";
import { demo, live } from "./helpers";

beforeAll(async () => {
  await migrate(() => {});
  await seedDemo({ reset: true });
}, 60_000);
afterAll(async () => {
  await closePool();
});

describe("investigation boards", () => {
  it("builds a board from a search snapshot with typed, sourced links", async () => {
    const plan = await makePlan(demo, "What changed in Harbor County in the last 24 hours?");
    const runId = await createRun(demo, plan, `board-${Date.now()}`);
    const id = await createBoardFromRun(demo, runId);
    const b = await getBoard(demo, id);
    const records = b.nodes.filter((n) => n.kind === "record");
    expect(b.nodes.filter((n) => n.kind === "question")).toHaveLength(1);
    expect(records.length).toBeGreaterThan(5);
    expect(b.nodes.some((n) => n.kind === "event")).toBe(true);
    // Every link between a record and anything else names a supporting record.
    for (const e of b.edges.filter((x) => x.rel !== "related" && x.rel !== "note-on")) expect(e.support_record_id).toBeTruthy();
    // A syndicated copy is linked to its original, not counted as independent.
    expect(b.edges.some((e) => e.rel === "duplicate-of")).toBe(true);
  });

  it("persists layout, notes and link review; is invisible from another workspace", async () => {
    const plan = await makePlan(demo, "What changed in Harbor County in the last 24 hours?");
    const runId = await createRun(demo, plan, `board2-${Date.now()}`);
    const id = await createBoardFromRun(demo, runId);
    const b = await getBoard(demo, id);
    const n = b.nodes.find((x) => x.kind === "record")!;
    await updateBoard(demo, id, { nodes: [{ id: n.id, x: 1234, y: -50, pinned: true }], layout: "manual" });
    const note = await addNote(demo, id, { label: "Check reopening time", body: "Two sources disagree.", x: 0, y: 0, attachTo: n.id });
    const e = b.edges[0]!;
    await updateEdge(demo, id, e.id, { reviewed: true });
    const after = await getBoard(demo, id);
    expect(after.board.layout).toBe("manual");
    expect(after.nodes.find((x) => x.id === n.id)).toMatchObject({ x: 1234, y: -50, pinned: true });
    expect(after.nodes.find((x) => x.id === note.id)?.kind).toBe("note");
    expect(after.edges.find((x) => x.id === e.id)?.reviewed).toBe(true);
    await expect(getBoard(live, id)).rejects.toThrow(/not found/i);
    await expect(updateBoard(live, id, { title: "x" })).rejects.toThrow(/not found/i);
    const count = await q1<{ n: number }>(`SELECT count(*)::int AS n FROM boards WHERE id = $1`, [id]);
    expect(count?.n).toBe(1);
  });

  it("refuses to build from another workspace's run", async () => {
    const plan = await makePlan(demo, "flood");
    const runId = await createRun(demo, plan, `board3-${Date.now()}`);
    await expect(createBoardFromRun(live, runId)).rejects.toThrow(/not found/i);
  });

  it("pins only the selected records, adds more without duplicates, and stays workspace-scoped", async () => {
    const plan = await makePlan(demo, "What changed in Harbor County in the last 24 hours?");
    const runId = await createRun(demo, plan, `board4-${Date.now()}`);
    const res = await getResults(demo, runId, { limit: 10 });
    const ids = (res.items as { id: string }[]).map((r) => r.id);
    expect(ids.length).toBeGreaterThan(3);
    const id = await createBoardFromRun(demo, runId, undefined, ids.slice(0, 2));
    const b = await getBoard(demo, id);
    expect(b.nodes.filter((n) => n.kind === "record").map((n) => n.ref_id).sort()).toEqual(ids.slice(0, 2).sort());
    const r = await pinRecords(demo, id, ids.slice(1, 4));
    expect(r).toEqual({ added: 2, alreadyOnBoard: 1 });
    const after = await getBoard(demo, id);
    expect(after.nodes.filter((n) => n.kind === "record")).toHaveLength(4);
    await expect(pinRecords(live, id, ids.slice(0, 1))).rejects.toThrow(/not found/i);
    await expect(createBoardFromRun(live, null, "x", ids.slice(0, 1))).rejects.toThrow(/none of the selected records/i);
  });
});
