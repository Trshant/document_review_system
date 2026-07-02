import type { Database } from "bun:sqlite";

const MIGRATIONS: Array<{ id: string; sql: string }> = [
  {
    id: "0001_init",
    sql: `
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'reviewer' CHECK (role IN ('admin', 'reviewer')),
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
      );
      CREATE UNIQUE INDEX IF NOT EXISTS users_email_idx ON users(email);

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL,
        ip TEXT,
        user_agent TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS document_reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        paperless_doc_id INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'in_review', 'flagged', 'cleared', 'escalated')),
        assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        updated_at INTEGER NOT NULL DEFAULT (unixepoch())
      );
      CREATE UNIQUE INDEX IF NOT EXISTS document_reviews_paperless_idx
        ON document_reviews(paperless_doc_id);

      CREATE TABLE IF NOT EXISTS comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        review_id INTEGER NOT NULL REFERENCES document_reviews(id) ON DELETE CASCADE,
        author_id INTEGER NOT NULL REFERENCES users(id),
        parent_id INTEGER,
        body TEXT NOT NULL,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS finding_tags (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT '#7c3aed',
        category TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
      );
      CREATE UNIQUE INDEX IF NOT EXISTS finding_tags_name_idx ON finding_tags(name);

      CREATE TABLE IF NOT EXISTS review_tags (
        review_id INTEGER NOT NULL REFERENCES document_reviews(id) ON DELETE CASCADE,
        tag_id INTEGER NOT NULL REFERENCES finding_tags(id) ON DELETE CASCADE,
        applied_by INTEGER NOT NULL REFERENCES users(id),
        applied_at INTEGER NOT NULL DEFAULT (unixepoch()),
        PRIMARY KEY (review_id, tag_id)
      );

      CREATE TABLE IF NOT EXISTS annotations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        review_id INTEGER NOT NULL REFERENCES document_reviews(id) ON DELETE CASCADE,
        page INTEGER NOT NULL,
        x REAL NOT NULL,
        y REAL NOT NULL,
        w REAL NOT NULL,
        h REAL NOT NULL,
        color TEXT NOT NULL DEFAULT '#fde047',
        note TEXT,
        author_id INTEGER NOT NULL REFERENCES users(id),
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS document_hashes (
        paperless_doc_id INTEGER PRIMARY KEY,
        sha256 TEXT NOT NULL,
        first_seen_at INTEGER NOT NULL DEFAULT (unixepoch()),
        last_verified_at INTEGER NOT NULL DEFAULT (unixepoch()),
        mismatch_count INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts INTEGER NOT NULL DEFAULT (unixepoch()),
        user_id INTEGER REFERENCES users(id),
        action TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT,
        before_json TEXT,
        after_json TEXT,
        ip TEXT,
        user_agent TEXT
      );
      CREATE INDEX IF NOT EXISTS audit_log_ts_idx ON audit_log(ts);
      CREATE INDEX IF NOT EXISTS audit_log_target_idx
        ON audit_log(target_type, target_id);

      CREATE TRIGGER IF NOT EXISTS audit_log_no_update
        BEFORE UPDATE ON audit_log
        BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
      CREATE TRIGGER IF NOT EXISTS audit_log_no_delete
        BEFORE DELETE ON audit_log
        BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
    `,
  },
  {
    id: "0002_sso_identities",
    sql: `
      CREATE TABLE IF NOT EXISTS user_identities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        provider TEXT NOT NULL CHECK (provider IN ('google', 'microsoft', 'github')),
        provider_user_id TEXT NOT NULL,
        email TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
      );
      CREATE UNIQUE INDEX IF NOT EXISTS user_identities_provider_idx
        ON user_identities(provider, provider_user_id);
      CREATE INDEX IF NOT EXISTS user_identities_user_idx
        ON user_identities(user_id);
    `,
  },
];

export function applyMigrations(sqlite: Database) {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
  `);

  for (const { id, sql } of MIGRATIONS) {
    const row = sqlite
      .query<{ id: string }, [string]>("SELECT id FROM _migrations WHERE id = ?")
      .get(id);
    if (row) continue;
    sqlite.transaction(() => {
      sqlite.exec(sql);
      sqlite.run("INSERT INTO _migrations (id) VALUES (?)", [id]);
    })();
    console.log(`[migrate] applied ${id}`);
  }
}

if (import.meta.main) {
  const { Database } = await import("bun:sqlite");
  const dbPath = process.env.DATABASE_PATH ?? "./data/review.db";
  const sqlite = new Database(dbPath, { create: true });
  applyMigrations(sqlite);
  console.log(`[migrate] done (${dbPath})`);
}
