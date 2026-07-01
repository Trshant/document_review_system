# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this project is

A forensic document-review tool built **on top of Paperless-ngx**. Paperless-ngx is the single source of truth for document bytes and Paperless-side metadata. The review app's SQLite DB stores only *review state*: assignments, statuses, comments, finding tags, PDF annotations, per-doc SHA-256 fingerprints, and an append-only audit log. The browser never gets a Paperless API token — all Paperless requests go through the review API, which streams file bytes through a SHA-256 hasher on every view and records a `fingerprint_mismatch` audit event if the bytes diverge from first ingest.

## Stack

- `apps/api` — **Bun** runtime, **Hono** web framework, **Drizzle** ORM against **SQLite** (via `bun:sqlite`)
- `apps/web` — **React 18** + **Vite 6** + **TypeScript**, **TanStack Query**, **Zustand**, **react-pdf** for the PDF viewer
- `docker-compose.yml` — paperless-ngx + postgres + redis + api + web on one network

## Running the stack

```bash
# first time — .env is generated with random secrets; grab admin passwords from the file
cp .env.example .env  # then edit or auto-fill (see below)

# stage 1: paperless
docker compose up -d paperless-broker paperless-db paperless-webserver
# wait ~1 min for the healthcheck to go green
docker inspect -f '{{.State.Health.Status}}' paperless-paperless-webserver-1

# stage 2: fetch a Paperless API token programmatically and write to .env
PW=$(grep '^PAPERLESS_ADMIN_PASSWORD=' .env | cut -d= -f2-)
TOKEN=$(curl -fsS -X POST http://localhost:8000/api/token/ \
  -H 'Content-Type: application/json' \
  -d "{\"username\":\"admin\",\"password\":\"$PW\"}" | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")
sed -i "s|^PAPERLESS_TOKEN=.*|PAPERLESS_TOKEN=$TOKEN|" .env

# stage 3: api + web
docker compose up -d --build api web
```

URLs: review app `:5173` · api `:3000` · paperless `:8000`. Login uses `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` from `.env`.

**Add documents**: drop files into `paperless-data/consume/` or upload via Paperless UI at `:8000`. First OCR pass takes 30s–2min per doc.

## Editing code (important gotcha)

**Neither app has a bind-mount for source code.** The Dockerfiles `COPY .` at build time, so **edits on the host do not hot-reload inside the container**. After changing any file under `apps/api/src` or `apps/web/src`:

```bash
docker compose up -d --build api    # or web
```

Container names are `paperless-api-1` and `paperless-web-1` (the Compose project prefix, not the service name).

## Type-checking locally (without Bun installed)

Both apps have their tsconfigs and installed node deps; run `tsc` from `node_modules/.bin` directly:

```bash
# frontend
cd apps/web && ./node_modules/.bin/tsc -b            # typecheck
./node_modules/.bin/vite build                       # production bundle

# backend (needs api deps installed via npm even though it runs under Bun)
cd apps/api && ./node_modules/.bin/tsc --noEmit
```

There is no test suite yet.

## Architecture — the parts that need reading multiple files to grasp

### Paperless as the source of truth

`apps/api/src/paperless/client.ts` is a thin typed wrapper around Paperless's REST API using one **service token** (`PAPERLESS_TOKEN`). The api uses it from two places:

- **Metadata routes** (`routes/docs.ts`) merge Paperless documents with any matching row in `document_reviews` before returning to the browser.
- **File proxy** (`routes/files.ts`) streams bytes from `/api/documents/:id/{preview,download,thumb}/` through the api. On `preview` and `download` it tees the stream through a SHA-256 hasher (`Bun.CryptoHasher`), then compares the digest against `document_hashes` — on divergence it writes a `fingerprint_mismatch` audit row and increments `mismatch_count`. Every proxied view also emits a `view_document` / `download_document` audit event.

### Reviews are created lazily

`routes/reviews.ts` uses `loadOrCreate(paperlessDocId)` — the first time a doc is opened, a `document_reviews` row is inserted with `status='pending'`. All comment/tag/annotation writes go through that row's `id`, not the Paperless document id. Endpoints exposed to the frontend are keyed by *Paperless* id (`/reviews/by-doc/:paperlessId`) so the browser never needs to know the internal review id.

### Append-only audit log

Schema is in `apps/api/src/db/schema.ts`; the DDL and migration runner are in `apps/api/src/db/migrate.ts`. Two SQLite triggers (`audit_log_no_update`, `audit_log_no_delete`) raise `ABORT` on any UPDATE/DELETE against `audit_log`. **Never bypass this** — if the audit log needs to be redacted, add a *new* redaction event, don't mutate an existing row.

`apps/api/src/audit/index.ts` exposes `appendAudit(...)` and `auditFromContext(c, ...)`. Every mutating route calls one of them with `before` / `after` snapshots.

### Frontend viewer dispatch

`apps/web/src/components/DocumentViewer.tsx` picks a viewer by `doc.mime_type` (plus a filename-extension fallback):

- `image/{jpeg,png,gif,webp,bmp,svg}` → **ImageViewer** using `/api/files/:id/download`
- `text/*` (or `.txt/.md/.csv/.json/.yaml/.xml/.html` extensions) → **TextViewer** using `/api/files/:id/preview` (Paperless returns raw text bytes for these; there is no archive PDF)
- Everything else → **PdfViewer** using `/api/files/:id/preview` (Paperless generates an archive PDF for PDFs, DOCX, XLSX, EML, TIFF, etc.)

All three viewers share the drag-to-annotate overlay via `useDragRect()` (in `annotationDraft.ts`) and `<RectOverlay>` — annotations are stored with **normalized 0–1 coordinates** relative to the rendered page, so they survive zoom changes.

### Auth

Argon2id + opaque session cookies (`HttpOnly; SameSite=Lax`). Signup is disabled at the API level; admins create users via `/api/admin/users`. The initial admin is seeded from `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` on api boot (`apps/api/src/auth/seed.ts`).

## Known non-obvious constraints

- **`pdfjs-dist` must be pinned exactly to the version react-pdf uses internally** (currently `4.8.69`). A `^4.8.69` will resolve to a later minor and the PDF worker will refuse to load with an "API version does not match Worker version" error. If you upgrade react-pdf, also update the pin in `apps/web/package.json`.

- **Hono sub-routes don't match trailing slashes.** `app.route("/api/docs", subApp)` with `subApp.get("/", h)` matches `GET /api/docs` but **404s on `GET /api/docs/`**. Frontend API calls must use the no-trailing-slash form (e.g. `/docs`, `/tags`, `/audit`).

- **The PDF viewer needs credentials cross-origin.** The web app is served from `:5173`, the api from `:3000`. `<Document>` is fed `{ url, withCredentials: true }` and `<img>` uses `crossOrigin="use-credentials"`. If you change the CORS config in `apps/api/src/index.ts`, keep `credentials: true`, keep `Range`/`If-Range` in `allowHeaders`, and keep `Content-Length`/`Content-Range`/`Content-Disposition`/`Accept-Ranges` in `exposeHeaders` — pdf.js sends Range requests and needs those headers exposed for streaming.

- **`optimizeDeps.exclude: ["pdfjs-dist"]`** in `vite.config.ts` is required — otherwise Vite's dep optimizer tries to pre-bundle the pdf worker as a regular module and dies with `The file does not exist at ".../pdfjs-dist_build_pdf__worker__min__mjs.js"`.

- **Paperless preview for `text/plain` is not a PDF.** `/api/documents/:id/preview/` returns the raw text bytes for text originals (no archive PDF is generated). TextViewer handles this.

- **`archived_file_name` may be null** for exotic formats Paperless can't convert. In that case `/preview/` will 404 upstream and the api returns 502. The PdfViewer will show its "Failed to load PDF" banner; users can still use the "Download original" button on the toolbar.

## Env vars that matter

- `PAPERLESS_TOKEN` — must be set before the api starts, or Paperless will reject its requests
- `WEB_ORIGIN` (default `http://localhost:5173`) — the exact origin the api's CORS middleware trusts; must match where the browser is loading the app from
- `DATABASE_PATH` (default `/data/review.db`) — bind-mounted from `./data` on the host
- `SESSION_SECRET`, `INITIAL_ADMIN_*`, `PAPERLESS_ADMIN_*` — see `.env.example`
