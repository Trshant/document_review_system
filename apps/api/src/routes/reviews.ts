import { Hono } from "hono";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import {
  annotations,
  comments,
  documentReviews,
  findingTags,
  reviewTags,
  users,
} from "../db/schema";
import { requireUser } from "../auth/middleware";
import { auditFromContext } from "../audit";

const app = new Hono();
app.use("*", requireUser);

const reviewStatus = z.enum([
  "pending",
  "in_review",
  "flagged",
  "cleared",
  "escalated",
]);

function loadOrCreate(paperlessDocId: number) {
  let row = db
    .select()
    .from(documentReviews)
    .where(eq(documentReviews.paperlessDocId, paperlessDocId))
    .get();
  if (!row) {
    const inserted = db
      .insert(documentReviews)
      .values({ paperlessDocId })
      .returning()
      .get();
    row = inserted;
  }
  return row;
}

app.get("/", (c) => {
  const status = c.req.query("status");
  const assignedTo = c.req.query("assigned_to");
  const where = [] as any[];
  if (status) where.push(eq(documentReviews.status, status as any));
  if (assignedTo) where.push(eq(documentReviews.assignedTo, Number(assignedTo)));
  const rows = db
    .select()
    .from(documentReviews)
    .where(where.length ? and(...where) : undefined)
    .all();
  return c.json(rows);
});

app.get("/by-doc/:paperlessId", (c) => {
  const paperlessDocId = Number(c.req.param("paperlessId"));
  if (!Number.isFinite(paperlessDocId)) return c.json({ error: "bad_id" }, 400);
  const review = loadOrCreate(paperlessDocId);

  const cmts = db
    .select({
      comment: comments,
      author: { id: users.id, displayName: users.displayName, email: users.email },
    })
    .from(comments)
    .innerJoin(users, eq(users.id, comments.authorId))
    .where(eq(comments.reviewId, review.id))
    .all();

  const tags = db
    .select({ tag: findingTags, appliedBy: reviewTags.appliedBy, appliedAt: reviewTags.appliedAt })
    .from(reviewTags)
    .innerJoin(findingTags, eq(findingTags.id, reviewTags.tagId))
    .where(eq(reviewTags.reviewId, review.id))
    .all();

  const anns = db
    .select()
    .from(annotations)
    .where(eq(annotations.reviewId, review.id))
    .all();

  return c.json({ review, comments: cmts, tags, annotations: anns });
});

const patchSchema = z.object({
  status: reviewStatus.optional(),
  assignedTo: z.number().int().nullable().optional(),
});

app.patch("/by-doc/:paperlessId", async (c) => {
  const paperlessDocId = Number(c.req.param("paperlessId"));
  if (!Number.isFinite(paperlessDocId)) return c.json({ error: "bad_id" }, 400);
  const body = patchSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: "invalid_input" }, 400);

  const before = loadOrCreate(paperlessDocId);
  const patch: Record<string, unknown> = { updatedAt: sql`unixepoch()` };
  if (body.data.status !== undefined) patch.status = body.data.status;
  if (body.data.assignedTo !== undefined) patch.assignedTo = body.data.assignedTo;

  const after = db
    .update(documentReviews)
    .set(patch)
    .where(eq(documentReviews.id, before.id))
    .returning()
    .get();

  if (body.data.status !== undefined && body.data.status !== before.status) {
    auditFromContext(c, {
      action: "change_status",
      targetType: "review",
      targetId: before.id,
      before: { status: before.status },
      after: { status: after.status },
    });
  }
  if (
    body.data.assignedTo !== undefined &&
    body.data.assignedTo !== before.assignedTo
  ) {
    auditFromContext(c, {
      action: "assign_review",
      targetType: "review",
      targetId: before.id,
      before: { assignedTo: before.assignedTo },
      after: { assignedTo: after.assignedTo },
    });
  }
  return c.json(after);
});

const commentSchema = z.object({
  body: z.string().min(1).max(10_000),
  parentId: z.number().int().nullable().optional(),
});

app.post("/by-doc/:paperlessId/comments", async (c) => {
  const paperlessDocId = Number(c.req.param("paperlessId"));
  if (!Number.isFinite(paperlessDocId)) return c.json({ error: "bad_id" }, 400);
  const body = commentSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: "invalid_input" }, 400);
  const review = loadOrCreate(paperlessDocId);
  const user = c.get("user");

  const inserted = db
    .insert(comments)
    .values({
      reviewId: review.id,
      authorId: user.id,
      parentId: body.data.parentId ?? null,
      body: body.data.body,
    })
    .returning()
    .get();
  auditFromContext(c, {
    action: "add_comment",
    targetType: "comment",
    targetId: inserted.id,
    after: { reviewId: review.id, body: inserted.body },
  });
  return c.json(inserted, 201);
});

app.delete("/comments/:commentId", (c) => {
  const id = Number(c.req.param("commentId"));
  if (!Number.isFinite(id)) return c.json({ error: "bad_id" }, 400);
  const user = c.get("user");
  const existing = db.select().from(comments).where(eq(comments.id, id)).get();
  if (!existing) return c.json({ error: "not_found" }, 404);
  if (existing.authorId !== user.id && user.role !== "admin") {
    return c.json({ error: "forbidden" }, 403);
  }
  db.delete(comments).where(eq(comments.id, id)).run();
  auditFromContext(c, {
    action: "delete_comment",
    targetType: "comment",
    targetId: id,
    before: existing,
  });
  return c.json({ ok: true });
});

const tagApplySchema = z.object({ tagId: z.number().int() });

app.post("/by-doc/:paperlessId/tags", async (c) => {
  const paperlessDocId = Number(c.req.param("paperlessId"));
  if (!Number.isFinite(paperlessDocId)) return c.json({ error: "bad_id" }, 400);
  const body = tagApplySchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: "invalid_input" }, 400);
  const review = loadOrCreate(paperlessDocId);
  const user = c.get("user");
  const tag = db.select().from(findingTags).where(eq(findingTags.id, body.data.tagId)).get();
  if (!tag) return c.json({ error: "tag_not_found" }, 404);
  db.insert(reviewTags)
    .values({ reviewId: review.id, tagId: tag.id, appliedBy: user.id })
    .onConflictDoNothing()
    .run();
  auditFromContext(c, {
    action: "add_tag",
    targetType: "review",
    targetId: review.id,
    after: { tagId: tag.id, tagName: tag.name },
  });
  return c.json({ ok: true });
});

app.delete("/by-doc/:paperlessId/tags/:tagId", (c) => {
  const paperlessDocId = Number(c.req.param("paperlessId"));
  const tagId = Number(c.req.param("tagId"));
  if (!Number.isFinite(paperlessDocId) || !Number.isFinite(tagId)) {
    return c.json({ error: "bad_id" }, 400);
  }
  const review = loadOrCreate(paperlessDocId);
  db.delete(reviewTags)
    .where(and(eq(reviewTags.reviewId, review.id), eq(reviewTags.tagId, tagId)))
    .run();
  auditFromContext(c, {
    action: "remove_tag",
    targetType: "review",
    targetId: review.id,
    before: { tagId },
  });
  return c.json({ ok: true });
});

const annotationCreateSchema = z.object({
  page: z.number().int().min(1),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0).max(1),
  h: z.number().min(0).max(1),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  note: z.string().max(5_000).optional(),
});

app.post("/by-doc/:paperlessId/annotations", async (c) => {
  const paperlessDocId = Number(c.req.param("paperlessId"));
  if (!Number.isFinite(paperlessDocId)) return c.json({ error: "bad_id" }, 400);
  const body = annotationCreateSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: "invalid_input" }, 400);
  const review = loadOrCreate(paperlessDocId);
  const user = c.get("user");
  const inserted = db
    .insert(annotations)
    .values({
      reviewId: review.id,
      page: body.data.page,
      x: body.data.x,
      y: body.data.y,
      w: body.data.w,
      h: body.data.h,
      color: body.data.color ?? "#fde047",
      note: body.data.note ?? null,
      authorId: user.id,
    })
    .returning()
    .get();
  auditFromContext(c, {
    action: "add_annotation",
    targetType: "annotation",
    targetId: inserted.id,
    after: inserted,
  });
  return c.json(inserted, 201);
});

const annotationPatchSchema = z.object({
  note: z.string().max(5_000).nullable().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

app.patch("/annotations/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isFinite(id)) return c.json({ error: "bad_id" }, 400);
  const body = annotationPatchSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: "invalid_input" }, 400);
  const user = c.get("user");
  const before = db.select().from(annotations).where(eq(annotations.id, id)).get();
  if (!before) return c.json({ error: "not_found" }, 404);
  if (before.authorId !== user.id && user.role !== "admin") {
    return c.json({ error: "forbidden" }, 403);
  }
  const after = db
    .update(annotations)
    .set({
      note: body.data.note ?? before.note,
      color: body.data.color ?? before.color,
    })
    .where(eq(annotations.id, id))
    .returning()
    .get();
  auditFromContext(c, {
    action: "edit_annotation",
    targetType: "annotation",
    targetId: id,
    before,
    after,
  });
  return c.json(after);
});

app.delete("/annotations/:id", (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isFinite(id)) return c.json({ error: "bad_id" }, 400);
  const user = c.get("user");
  const before = db.select().from(annotations).where(eq(annotations.id, id)).get();
  if (!before) return c.json({ error: "not_found" }, 404);
  if (before.authorId !== user.id && user.role !== "admin") {
    return c.json({ error: "forbidden" }, 403);
  }
  db.delete(annotations).where(eq(annotations.id, id)).run();
  auditFromContext(c, {
    action: "delete_annotation",
    targetType: "annotation",
    targetId: id,
    before,
  });
  return c.json({ ok: true });
});

export default app;
