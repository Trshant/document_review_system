import { Hono } from "hono";
import { and, desc, eq, gte, lte, like } from "drizzle-orm";
import { db } from "../db";
import { auditLog, users } from "../db/schema";
import { requireUser, requireAdmin } from "../auth/middleware";

const app = new Hono();
app.use("*", requireUser, requireAdmin);

app.get("/", (c) => {
  const url = new URL(c.req.url);
  const action = url.searchParams.get("action");
  const targetType = url.searchParams.get("target_type");
  const targetId = url.searchParams.get("target_id");
  const userId = url.searchParams.get("user_id");
  const since = url.searchParams.get("since");
  const until = url.searchParams.get("until");
  const limit = Math.min(Number(url.searchParams.get("limit") ?? 100), 1000);

  const conds = [] as any[];
  if (action) conds.push(like(auditLog.action, action));
  if (targetType) conds.push(eq(auditLog.targetType, targetType));
  if (targetId) conds.push(eq(auditLog.targetId, targetId));
  if (userId) conds.push(eq(auditLog.userId, Number(userId)));
  if (since) conds.push(gte(auditLog.ts, Number(since)));
  if (until) conds.push(lte(auditLog.ts, Number(until)));

  const rows = db
    .select({
      entry: auditLog,
      actor: { id: users.id, email: users.email, displayName: users.displayName },
    })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.userId))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(auditLog.id))
    .limit(limit)
    .all();

  return c.json(rows);
});

export default app;
