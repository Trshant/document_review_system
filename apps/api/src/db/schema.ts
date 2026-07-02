import { sql } from "drizzle-orm";
import {
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const now = sql`(unixepoch())`;

export const users = sqliteTable(
  "users",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    displayName: text("display_name").notNull(),
    role: text("role", { enum: ["admin", "reviewer"] }).notNull().default("reviewer"),
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => ({
    emailIdx: uniqueIndex("users_email_idx").on(t.email),
  }),
);

export const userIdentities = sqliteTable(
  "user_identities",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider", {
      enum: ["google", "microsoft", "github"],
    }).notNull(),
    providerUserId: text("provider_user_id").notNull(),
    email: text("email"),
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => ({
    providerIdx: uniqueIndex("user_identities_provider_idx").on(
      t.provider,
      t.providerUserId,
    ),
  }),
);

export const sessions = sqliteTable("sessions", {
  token: text("token").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at").notNull(),
  ip: text("ip"),
  userAgent: text("user_agent"),
  createdAt: integer("created_at").notNull().default(now),
});

export const documentReviews = sqliteTable(
  "document_reviews",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    paperlessDocId: integer("paperless_doc_id").notNull(),
    status: text("status", {
      enum: ["pending", "in_review", "flagged", "cleared", "escalated"],
    })
      .notNull()
      .default("pending"),
    assignedTo: integer("assigned_to").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at").notNull().default(now),
    updatedAt: integer("updated_at").notNull().default(now),
  },
  (t) => ({
    paperlessDocIdx: uniqueIndex("document_reviews_paperless_idx").on(t.paperlessDocId),
  }),
);

export const comments = sqliteTable("comments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  reviewId: integer("review_id")
    .notNull()
    .references(() => documentReviews.id, { onDelete: "cascade" }),
  authorId: integer("author_id")
    .notNull()
    .references(() => users.id),
  parentId: integer("parent_id"),
  body: text("body").notNull(),
  createdAt: integer("created_at").notNull().default(now),
});

export const findingTags = sqliteTable(
  "finding_tags",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    color: text("color").notNull().default("#7c3aed"),
    category: text("category"),
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => ({
    nameIdx: uniqueIndex("finding_tags_name_idx").on(t.name),
  }),
);

export const reviewTags = sqliteTable(
  "review_tags",
  {
    reviewId: integer("review_id")
      .notNull()
      .references(() => documentReviews.id, { onDelete: "cascade" }),
    tagId: integer("tag_id")
      .notNull()
      .references(() => findingTags.id, { onDelete: "cascade" }),
    appliedBy: integer("applied_by")
      .notNull()
      .references(() => users.id),
    appliedAt: integer("applied_at").notNull().default(now),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.reviewId, t.tagId] }),
  }),
);

export const annotations = sqliteTable("annotations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  reviewId: integer("review_id")
    .notNull()
    .references(() => documentReviews.id, { onDelete: "cascade" }),
  page: integer("page").notNull(),
  x: real("x").notNull(),
  y: real("y").notNull(),
  w: real("w").notNull(),
  h: real("h").notNull(),
  color: text("color").notNull().default("#fde047"),
  note: text("note"),
  authorId: integer("author_id")
    .notNull()
    .references(() => users.id),
  createdAt: integer("created_at").notNull().default(now),
});

export const documentHashes = sqliteTable("document_hashes", {
  paperlessDocId: integer("paperless_doc_id").primaryKey(),
  sha256: text("sha256").notNull(),
  firstSeenAt: integer("first_seen_at").notNull().default(now),
  lastVerifiedAt: integer("last_verified_at").notNull().default(now),
  mismatchCount: integer("mismatch_count").notNull().default(0),
});

export const auditLog = sqliteTable("audit_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ts: integer("ts").notNull().default(now),
  userId: integer("user_id").references(() => users.id),
  action: text("action").notNull(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id"),
  beforeJson: text("before_json"),
  afterJson: text("after_json"),
  ip: text("ip"),
  userAgent: text("user_agent"),
});

export type User = typeof users.$inferSelect;
export type UserIdentity = typeof userIdentities.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type DocumentReview = typeof documentReviews.$inferSelect;
export type Comment = typeof comments.$inferSelect;
export type FindingTag = typeof findingTags.$inferSelect;
export type Annotation = typeof annotations.$inferSelect;
export type DocumentHash = typeof documentHashes.$inferSelect;
export type AuditLog = typeof auditLog.$inferSelect;
