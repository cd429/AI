/**
 * Deterministic board layouts (pure; used on the server for the first arrangement and in the browser for presets).
 * Same input → same positions. Pinned nodes keep their coordinates.
 */
export type BoardLayout = "radial" | "source" | "chronology" | "manual";

export interface LayoutNode {
  id: string;
  kind: "question" | "record" | "event" | "source-group" | "note";
  group?: string | null; // source family for records/groups
  time?: string | null; // ISO, for chronology
  x: number;
  y: number;
  pinned?: boolean;
}

export const CARD_W = 248;
export const CARD_H = 112;

function byId(a: LayoutNode, b: LayoutNode) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function layoutBoard<T extends LayoutNode>(nodes: T[], preset: BoardLayout): T[] {
  if (preset === "manual") return nodes;
  const out = nodes.map((n) => ({ ...n }));
  const free = (n: T) => !n.pinned;
  const question = out.find((n) => n.kind === "question");
  const groups = out.filter((n) => n.kind === "source-group").sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "") || byId(a, b));
  const records = out.filter((n) => n.kind === "record").sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "") || (b.time ?? "").localeCompare(a.time ?? "") || byId(a, b));
  const events = out.filter((n) => n.kind === "event").sort(byId);
  const notes = out.filter((n) => n.kind === "note").sort(byId);
  const set = (n: T, x: number, y: number) => {
    if (free(n)) {
      n.x = Math.round(x);
      n.y = Math.round(y);
    }
  };

  if (preset === "radial") {
    if (question) set(question, -CARD_W / 2, -CARD_H / 2);
    const gN = Math.max(groups.length, 1);
    const rEvents = events.length ? Math.max(300, (events.length * (CARD_W + 30)) / (2 * Math.PI)) : 0;
    events.forEach((e, i) => {
      const a = (i / events.length) * 2 * Math.PI - Math.PI / 2 + Math.PI / Math.max(events.length, 1);
      set(e, Math.cos(a) * rEvents - CARD_W / 2, Math.sin(a) * rEvents * 0.8 - CARD_H / 2);
    });
    const rGroups = Math.max(rEvents + 220, 380, (gN * (CARD_W + 40)) / (2 * Math.PI));
    groups.forEach((g, i) => {
      const a = (i / gN) * 2 * Math.PI - Math.PI / 2;
      set(g, Math.cos(a) * rGroups - CARD_W / 2, Math.sin(a) * rGroups * 0.8 - CARD_H / 2);
      const mine = records.filter((r) => r.group === g.group);
      const rRec = rGroups + 200;
      const spread = Math.min(((2 * Math.PI) / gN) * 0.85, mine.length * 0.2);
      mine.forEach((r, j) => {
        const ring = Math.floor(j / 6);
        const k = j % 6;
        const per = Math.min(6, mine.length - ring * 6);
        const aa = a + (per > 1 ? (k / (per - 1) - 0.5) * spread : 0);
        const rr = rRec + ring * (CARD_H + 60);
        set(r, Math.cos(aa) * rr - CARD_W / 2, Math.sin(aa) * rr * 0.8 - CARD_H / 2);
      });
    });
    // Records whose family has no group card: outer ring.
    const loose = records.filter((r) => !groups.some((g) => g.group === r.group));
    loose.forEach((r, i) => {
      const a = (i / Math.max(loose.length, 1)) * 2 * Math.PI;
      set(r, Math.cos(a) * (rGroups + 300) - CARD_W / 2, Math.sin(a) * (rGroups + 300) * 0.8 - CARD_H / 2);
    });
    notes.forEach((n, i) => set(n, -CARD_W / 2 + (i - (notes.length - 1) / 2) * (CARD_W + 24), -CARD_H / 2 - 220));
    return out;
  }

  if (preset === "source") {
    const colW = CARD_W + 48;
    if (question) set(question, -CARD_W / 2, -CARD_H - 260);
    events.forEach((e, i) => set(e, -colW * (groups.length / 2) - colW - 40, i * (CARD_H + 24)));
    groups.forEach((g, i) => {
      const x = (i - groups.length / 2) * colW;
      set(g, x, 0);
      records.filter((r) => r.group === g.group).forEach((r, j) => set(r, x, (j + 1) * (CARD_H + 20) + 20));
    });
    notes.forEach((n, i) => set(n, (i - (notes.length - 1) / 2) * (CARD_W + 24) - CARD_W / 2, -CARD_H - 420));
    return out;
  }

  // chronology: x = time, lanes = source family; undated records in a separate column on the left.
  const lanes = Array.from(new Set(records.map((r) => r.group ?? "other"))).sort();
  const dated = records.filter((r) => r.time);
  const ts = dated.map((r) => new Date(r.time!).getTime());
  const t0 = Math.min(...ts);
  const t1 = Math.max(...ts);
  const width = Math.max(1200, dated.length * 90);
  const used = new Map<string, number>();
  if (question) set(question, -CARD_W - 120, -CARD_H - 200);
  records.forEach((r) => {
    const lane = lanes.indexOf(r.group ?? "other");
    const baseY = lane * (CARD_H + 80);
    if (!r.time) {
      const k = `undated:${lane}`;
      const c = used.get(k) ?? 0;
      used.set(k, c + 1);
      set(r, -CARD_W - 120, baseY + c * 18);
      return;
    }
    const x = t1 > t0 ? ((new Date(r.time).getTime() - t0) / (t1 - t0)) * width : 0;
    const slot = `${lane}:${Math.round(x / (CARD_W + 16))}`;
    const c = used.get(slot) ?? 0;
    used.set(slot, c + 1);
    set(r, x, baseY + c * 28);
  });
  groups.forEach((g) => set(g, -CARD_W * 2 - 200, lanes.indexOf(g.group ?? "other") * (CARD_H + 80)));
  events.forEach((e, i) => set(e, i * (CARD_W + 30), -CARD_H - 120));
  notes.forEach((n, i) => set(n, i * (CARD_W + 24), -CARD_H * 2 - 220));
  return out;
}

/** Bounding box of nodes, for "fit". */
export function bounds(nodes: { x: number; y: number }[]) {
  if (!nodes.length) return { minX: -400, minY: -300, maxX: 400, maxY: 300 };
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + CARD_W);
    maxY = Math.max(maxY, n.y + CARD_H);
  }
  return { minX, minY, maxX, maxY };
}
