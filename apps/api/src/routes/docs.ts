import { Hono } from "hono";
import { inArray } from "drizzle-orm";
import { db } from "../db";
import { documentReviews } from "../db/schema";
import { paperless, PaperlessError } from "../paperless/client";
import { requireUser } from "../auth/middleware";

const app = new Hono();
app.use("*", requireUser);

app.get("/", async (c) => {
  const url = new URL(c.req.url);
  const passthrough = new URLSearchParams();
  for (const [k, v] of url.searchParams) passthrough.set(k, v);
  if (!passthrough.has("page_size")) passthrough.set("page_size", "50");

  try {
    const list = await paperless.listDocuments(passthrough);
    const ids = list.results.map((d) => d.id);
    const reviews = ids.length
      ? db
          .select()
          .from(documentReviews)
          .where(inArray(documentReviews.paperlessDocId, ids))
          .all()
      : [];
    const byId = new Map(reviews.map((r) => [r.paperlessDocId, r]));
    return c.json({
      count: list.count,
      next: list.next,
      previous: list.previous,
      results: list.results.map((d) => ({
        ...d,
        review: byId.get(d.id) ?? null,
      })),
    });
  } catch (err) {
    if (err instanceof PaperlessError) {
      return c.json({ error: "paperless_error", status: err.status }, 502);
    }
    throw err;
  }
});

app.get("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isFinite(id)) return c.json({ error: "bad_id" }, 400);
  try {
    const doc = await paperless.getDocument(id);
    const review = db
      .select()
      .from(documentReviews)
      .where(inArray(documentReviews.paperlessDocId, [id]))
      .get();
    return c.json({ ...doc, review: review ?? null });
  } catch (err) {
    if (err instanceof PaperlessError) {
      return c.json({ error: "paperless_error", status: err.status }, 502);
    }
    throw err;
  }
});

app.get("/meta/tags", async (c) => {
  const tags = await paperless.listTags();
  return c.json(tags);
});

app.get("/meta/correspondents", async (c) => {
  const r = await paperless.listCorrespondents();
  return c.json(r);
});

app.get("/meta/document-types", async (c) => {
  const r = await paperless.listDocumentTypes();
  return c.json(r);
});

export default app;
