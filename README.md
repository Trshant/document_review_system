# Paperless Forensic Review

A document review tool on top of Paperless-ngx for forensic audit workflows.

- **Backend**: Bun + Hono + SQLite (Drizzle)
- **Frontend**: React + Vite + TypeScript
- **Storage**: Paperless-ngx (REST API, single source of truth for files)
- **Audit**: Append-only audit log + SHA-256 fingerprint verification on every file view

## Quick start

```bash
cp .env.example .env
# edit .env, then:
docker compose up -d paperless-broker paperless-db paperless-webserver
# wait for paperless to come up, log in at http://localhost:8000 (admin/<PAPERLESS_ADMIN_PASSWORD>)
# generate an API token: top-right user menu -> My profile -> "Create token"
# paste it as PAPERLESS_TOKEN in .env, then:
docker compose up -d api web
```

Frontend: <http://localhost:5173> · API: <http://localhost:3000> · Paperless: <http://localhost:8000>

Log into the review app with `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` from `.env`.

## Inspecting the audit log

```bash
sqlite3 data/review.db \
  "SELECT id, ts, user_id, action, target_type, target_id FROM audit_log ORDER BY id DESC LIMIT 20;"
```

`UPDATE` / `DELETE` on `audit_log` is rejected by a database trigger.
