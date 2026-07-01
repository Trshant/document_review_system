import { eq } from "drizzle-orm";
import { db } from "../db";
import { sessions, users, type User } from "../db/schema";

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
export const SESSION_COOKIE = "review_session";

function randomToken(bytes = 32): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Buffer.from(buf).toString("base64url");
}

export interface CreateSessionArgs {
  userId: number;
  ip: string | null;
  userAgent: string | null;
}

export function createSession(args: CreateSessionArgs): {
  token: string;
  expiresAt: number;
} {
  const token = randomToken();
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  db.insert(sessions)
    .values({
      token,
      userId: args.userId,
      expiresAt,
      ip: args.ip,
      userAgent: args.userAgent,
    })
    .run();
  return { token, expiresAt };
}

export function deleteSession(token: string) {
  db.delete(sessions).where(eq(sessions.token, token)).run();
}

export function lookupSession(token: string): User | null {
  const row = db
    .select({
      user: users,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.token, token))
    .get();
  if (!row) return null;
  if (row.expiresAt < Math.floor(Date.now() / 1000)) {
    deleteSession(token);
    return null;
  }
  return row.user;
}
