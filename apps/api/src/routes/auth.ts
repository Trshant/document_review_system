import { Hono } from "hono";
import { setCookie, deleteCookie, getCookie } from "hono/cookie";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { users } from "../db/schema";
import { verifyPassword } from "../auth/password";
import { SESSION_COOKIE, createSession, deleteSession } from "../auth/sessions";
import { appendAudit } from "../audit";
import { requireUser } from "../auth/middleware";
import sso from "./sso";

const app = new Hono();

app.route("/sso", sso);

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const COOKIE_OPTS = {
  httpOnly: true,
  sameSite: "Lax" as const,
  path: "/",
  secure: process.env.NODE_ENV === "production",
};

app.post("/login", async (c) => {
  const body = loginSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: "invalid_input" }, 400);

  const ip = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const userAgent = c.req.header("user-agent") ?? null;

  const user = db
    .select()
    .from(users)
    .where(eq(users.email, body.data.email))
    .get();

  if (!user) {
    appendAudit({
      userId: null,
      action: "login_failed",
      targetType: "user",
      targetId: body.data.email,
      ip,
      userAgent,
    });
    return c.json({ error: "invalid_credentials" }, 401);
  }

  // SSO-provisioned accounts carry an empty password hash and have no local
  // password — reject the password form for them rather than feeding argon2 an
  // invalid hash.
  if (!user.passwordHash) {
    appendAudit({
      userId: user.id,
      action: "login_failed",
      targetType: "user",
      targetId: user.id,
      ip,
      userAgent,
    });
    return c.json({ error: "invalid_credentials" }, 401);
  }

  const ok = await verifyPassword(user.passwordHash, body.data.password);
  if (!ok) {
    appendAudit({
      userId: user.id,
      action: "login_failed",
      targetType: "user",
      targetId: user.id,
      ip,
      userAgent,
    });
    return c.json({ error: "invalid_credentials" }, 401);
  }

  const session = createSession({ userId: user.id, ip, userAgent });
  setCookie(c, SESSION_COOKIE, session.token, {
    ...COOKIE_OPTS,
    expires: new Date(session.expiresAt * 1000),
  });
  appendAudit({
    userId: user.id,
    action: "login",
    targetType: "user",
    targetId: user.id,
    ip,
    userAgent,
  });
  return c.json({
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
  });
});

app.post("/logout", requireUser, (c) => {
  const token = getCookie(c, SESSION_COOKIE);
  const user = c.get("user");
  if (token) deleteSession(token);
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  appendAudit({
    userId: user.id,
    action: "logout",
    targetType: "user",
    targetId: user.id,
  });
  return c.json({ ok: true });
});

app.get("/me", requireUser, (c) => {
  const user = c.get("user");
  return c.json({
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
  });
});

export default app;
