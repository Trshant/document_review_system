import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { documentHashes } from "../db/schema";
import { paperless, PaperlessError } from "../paperless/client";
import { requireUser } from "../auth/middleware";
import { auditFromContext } from "../audit";

const app = new Hono();
app.use("*", requireUser);

type Kind = "preview" | "download" | "thumb";

function actionForKind(kind: Kind) {
  if (kind === "download") return "download_document" as const;
  if (kind === "thumb") return "view_thumbnail" as const;
  return "view_document" as const;
}

async function streamFile(c: any, id: number, kind: Kind) {
  let upstream: Response;
  try {
    upstream = await paperless.fetchFile(id, kind);
  } catch (err) {
    if (err instanceof PaperlessError) {
      return c.json({ error: "paperless_error", status: err.status }, 502);
    }
    throw err;
  }
  if (!upstream.body) return c.json({ error: "empty_upstream" }, 502);

  const contentType =
    upstream.headers.get("content-type") ?? "application/octet-stream";
  const contentLength = upstream.headers.get("content-length");
  const contentDisposition = upstream.headers.get("content-disposition");

  const hasher = new Bun.CryptoHasher("sha256");
  const reader = upstream.body.getReader();

  const verifyKinds: Kind[] = ["preview", "download"];
  const shouldVerify = verifyKinds.includes(kind);

  const teed = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) {
        controller.close();
        if (shouldVerify) verifyHash(id, hasher.digest("hex"), c);
        else auditFromContext(c, { action: actionForKind(kind), targetType: "document", targetId: id });
        return;
      }
      if (value) {
        if (shouldVerify) hasher.update(value);
        controller.enqueue(value);
      }
    },
    cancel(reason) {
      reader.cancel(reason).catch(() => {});
    },
  });

  const headers: Record<string, string> = { "content-type": contentType };
  if (contentLength) headers["content-length"] = contentLength;
  if (contentDisposition) headers["content-disposition"] = contentDisposition;
  return new Response(teed, { headers });
}

function verifyHash(paperlessDocId: number, sha256: string, c: any) {
  const existing = db
    .select()
    .from(documentHashes)
    .where(eq(documentHashes.paperlessDocId, paperlessDocId))
    .get();
  const nowSec = Math.floor(Date.now() / 1000);
  if (!existing) {
    db.insert(documentHashes)
      .values({
        paperlessDocId,
        sha256,
        firstSeenAt: nowSec,
        lastVerifiedAt: nowSec,
      })
      .run();
    auditFromContext(c, {
      action: "view_document",
      targetType: "document",
      targetId: paperlessDocId,
      after: { sha256, firstSeen: true },
    });
    return;
  }
  if (existing.sha256 !== sha256) {
    db.update(documentHashes)
      .set({
        lastVerifiedAt: nowSec,
        mismatchCount: existing.mismatchCount + 1,
      })
      .where(eq(documentHashes.paperlessDocId, paperlessDocId))
      .run();
    auditFromContext(c, {
      action: "fingerprint_mismatch",
      targetType: "document",
      targetId: paperlessDocId,
      before: { sha256: existing.sha256 },
      after: { sha256 },
    });
    return;
  }
  db.update(documentHashes)
    .set({ lastVerifiedAt: nowSec })
    .where(eq(documentHashes.paperlessDocId, paperlessDocId))
    .run();
  auditFromContext(c, {
    action: "view_document",
    targetType: "document",
    targetId: paperlessDocId,
  });
}

app.get("/:id/preview", (c) => streamFile(c, Number(c.req.param("id")), "preview"));
app.get("/:id/download", (c) => streamFile(c, Number(c.req.param("id")), "download"));
app.get("/:id/thumb", (c) => streamFile(c, Number(c.req.param("id")), "thumb"));

app.get("/:id/fingerprint", (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isFinite(id)) return c.json({ error: "bad_id" }, 400);
  const row = db
    .select()
    .from(documentHashes)
    .where(eq(documentHashes.paperlessDocId, id))
    .get();
  return c.json(row ?? null);
});

export default app;
