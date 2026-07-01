import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { findingTags } from "../db/schema";
import { requireUser, requireAdmin } from "../auth/middleware";
import { auditFromContext } from "../audit";

const app = new Hono();
app.use("*", requireUser);

app.get("/", (c) => c.json(db.select().from(findingTags).all()));

const tagSchema = z.object({
  name: z.string().min(1).max(80),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  category: z.string().max(80).optional().nullable(),
});

app.post("/", requireAdmin, async (c) => {
  const body = tagSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: "invalid_input" }, 400);
  const inserted = db
    .insert(findingTags)
    .values({
      name: body.data.name,
      color: body.data.color ?? "#7c3aed",
      category: body.data.category ?? null,
    })
    .returning()
    .get();
  auditFromContext(c, {
    action: "create_tag",
    targetType: "finding_tag",
    targetId: inserted.id,
    after: inserted,
  });
  return c.json(inserted, 201);
});

app.delete("/:id", requireAdmin, (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isFinite(id)) return c.json({ error: "bad_id" }, 400);
  const before = db.select().from(findingTags).where(eq(findingTags.id, id)).get();
  if (!before) return c.json({ error: "not_found" }, 404);
  db.delete(findingTags).where(eq(findingTags.id, id)).run();
  auditFromContext(c, {
    action: "delete_tag",
    targetType: "finding_tag",
    targetId: id,
    before,
  });
  return c.json({ ok: true });
});

export default app;
