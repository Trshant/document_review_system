import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { users } from "../db/schema";
import { hashPassword } from "../auth/password";
import { requireUser, requireAdmin } from "../auth/middleware";
import { auditFromContext } from "../audit";

const app = new Hono();
app.use("*", requireUser, requireAdmin);

app.get("/users", (c) =>
  c.json(
    db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        role: users.role,
        createdAt: users.createdAt,
      })
      .from(users)
      .all(),
  ),
);

const createUserSchema = z.object({
  email: z.string().email(),
  displayName: z.string().min(1).max(120),
  password: z.string().min(8),
  role: z.enum(["admin", "reviewer"]).default("reviewer"),
});

app.post("/users", async (c) => {
  const body = createUserSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: "invalid_input" }, 400);
  const passwordHash = await hashPassword(body.data.password);
  try {
    const inserted = db
      .insert(users)
      .values({
        email: body.data.email,
        passwordHash,
        displayName: body.data.displayName,
        role: body.data.role,
      })
      .returning({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        role: users.role,
        createdAt: users.createdAt,
      })
      .get();
    auditFromContext(c, {
      action: "create_user",
      targetType: "user",
      targetId: inserted.id,
      after: inserted,
    });
    return c.json(inserted, 201);
  } catch (err) {
    if (String(err).includes("UNIQUE")) {
      return c.json({ error: "email_taken" }, 409);
    }
    throw err;
  }
});

app.delete("/users/:id", (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isFinite(id)) return c.json({ error: "bad_id" }, 400);
  const actor = c.get("user");
  if (id === actor.id) return c.json({ error: "cannot_delete_self" }, 400);
  const before = db.select().from(users).where(eq(users.id, id)).get();
  if (!before) return c.json({ error: "not_found" }, 404);
  db.delete(users).where(eq(users.id, id)).run();
  auditFromContext(c, {
    action: "delete_user",
    targetType: "user",
    targetId: id,
    before: { id: before.id, email: before.email, role: before.role },
  });
  return c.json({ ok: true });
});

export default app;
