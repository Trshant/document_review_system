import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import "./db";
import { seedInitialAdmin } from "./auth/seed";
import auth from "./routes/auth";
import docs from "./routes/docs";
import files from "./routes/files";
import reviews from "./routes/reviews";
import tags from "./routes/tags";
import audit from "./routes/audit";
import admin from "./routes/admin";

const app = new Hono();

const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:5173";
app.use(
  "*",
  cors({
    origin: webOrigin,
    credentials: true,
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization", "Range", "If-Range"],
    exposeHeaders: [
      "Content-Length",
      "Content-Range",
      "Content-Disposition",
      "Accept-Ranges",
    ],
  }),
);
app.use("*", logger());

app.get("/api/health", (c) => c.json({ ok: true }));
app.route("/api/auth", auth);
app.route("/api/docs", docs);
app.route("/api/files", files);
app.route("/api/reviews", reviews);
app.route("/api/tags", tags);
app.route("/api/audit", audit);
app.route("/api/admin", admin);

app.onError((err, c) => {
  console.error("[api]", err);
  return c.json({ error: "internal_error" }, 500);
});

await seedInitialAdmin();

const port = Number(process.env.API_PORT ?? 3000);
console.log(`[api] listening on http://0.0.0.0:${port}`);

export default {
  port,
  fetch: app.fetch,
};
