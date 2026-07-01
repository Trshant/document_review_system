import type { Context, Next } from "hono";
import { getCookie } from "hono/cookie";
import { SESSION_COOKIE, lookupSession } from "./sessions";
import type { User } from "../db/schema";

declare module "hono" {
  interface ContextVariableMap {
    user: User;
  }
}

export async function requireUser(c: Context, next: Next) {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return c.json({ error: "unauthorized" }, 401);
  const user = lookupSession(token);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  c.set("user", user);
  await next();
}

export async function requireAdmin(c: Context, next: Next) {
  const user = c.get("user");
  if (!user || user.role !== "admin") {
    return c.json({ error: "forbidden" }, 403);
  }
  await next();
}
