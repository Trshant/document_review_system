import type { Context } from "hono";
import { db } from "../db";
import { auditLog } from "../db/schema";

export type AuditAction =
  | "login"
  | "login_failed"
  | "logout"
  | "sso_login"
  | "sso_login_failed"
  | "link_identity"
  | "view_document"
  | "download_document"
  | "view_thumbnail"
  | "create_review"
  | "assign_review"
  | "change_status"
  | "add_comment"
  | "delete_comment"
  | "add_tag"
  | "remove_tag"
  | "create_tag"
  | "delete_tag"
  | "add_annotation"
  | "edit_annotation"
  | "delete_annotation"
  | "fingerprint_mismatch"
  | "create_user"
  | "delete_user"
  | "export";

export interface AppendAuditArgs {
  userId: number | null;
  action: AuditAction;
  targetType: string;
  targetId?: string | number | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  userAgent?: string | null;
}

export function appendAudit(args: AppendAuditArgs) {
  db.insert(auditLog)
    .values({
      userId: args.userId,
      action: args.action,
      targetType: args.targetType,
      targetId: args.targetId == null ? null : String(args.targetId),
      beforeJson: args.before == null ? null : JSON.stringify(args.before),
      afterJson: args.after == null ? null : JSON.stringify(args.after),
      ip: args.ip ?? null,
      userAgent: args.userAgent ?? null,
    })
    .run();
}

export function auditFromContext(
  c: Context,
  args: Omit<AppendAuditArgs, "ip" | "userAgent" | "userId"> & { userId?: number | null },
) {
  const ip =
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ??
    c.req.header("x-real-ip") ??
    null;
  const userAgent = c.req.header("user-agent") ?? null;
  const userFromCtx = c.get("user") as { id: number } | undefined;
  appendAudit({
    ...args,
    userId: args.userId ?? userFromCtx?.id ?? null,
    ip,
    userAgent,
  });
}
