import { z } from "zod";
const bbox = z
  .string()
  .regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?$/)
  .transform((s) => s.split(",").map(Number) as [number, number, number, number])
  .refine(([w, s, e, n]) => w >= -180 && w <= 180 && e >= -180 && e <= 180 && s >= -90 && s <= 90 && n >= -90 && n <= 90 && s <= n, "invalid bbox");
const list = z.string().max(400).transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 20));
export const EventQuery = z.object({
  since: z.string().datetime().optional(),
  until: z.string().datetime().optional(),
  bbox: bbox.optional(),
  categories: list.optional(),
  states: list.optional(),
  officialOnly: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  hideUnverified: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  located: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  text: z.string().max(200).optional(),
  runId: z.string().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  cursor: z.coerce.number().int().min(0).max(100000).optional(),
  buckets: z.coerce.number().int().min(4).max(96).optional(),
  timeBasis: z.enum(["occurred", "published"]).optional(),
});
