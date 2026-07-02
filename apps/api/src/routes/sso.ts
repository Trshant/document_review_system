import { Hono, type Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { SESSION_COOKIE, createSession } from "../auth/sessions";
import { appendAudit } from "../audit";
import {
  buildAuthUrl,
  exchangeAndFetchProfile,
  getProvider,
  getProviders,
  randomUrlToken,
  resolveUser,
  signTx,
  verifyTx,
  SsoError,
  type ProviderId,
} from "../auth/oauth";

const app = new Hono();

const WEB_ORIGIN = process.env.WEB_ORIGIN ?? "http://localhost:5173";
const TX_COOKIE = "sso_tx";
const TX_COOKIE_PATH = "/api/auth/sso";
const IS_PROD = process.env.NODE_ENV === "production";

const TX_COOKIE_OPTS = {
  httpOnly: true,
  sameSite: "Lax" as const,
  path: TX_COOKIE_PATH,
  secure: IS_PROD,
  maxAge: 600,
};

const SESSION_COOKIE_OPTS = {
  httpOnly: true,
  sameSite: "Lax" as const,
  path: "/",
  secure: IS_PROD,
};

function clientMeta(c: Context) {
  const ip =
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ??
    c.req.header("x-real-ip") ??
    null;
  const userAgent = c.req.header("user-agent") ?? null;
  return { ip, userAgent };
}

// Which providers are configured — the login page renders a button per entry.
app.get("/providers", (c) => {
  const providers = getProviders();
  const enabled = (Object.values(providers).filter(Boolean) as NonNullable<
    ReturnType<typeof getProviders>[ProviderId]
  >[]).map((p) => ({ id: p.id, label: p.label }));
  return c.json(enabled);
});

// Kick off the authorization-code flow: stash a signed CSRF/PKCE transaction in
// a short-lived cookie and redirect the browser to the identity provider.
app.get("/:provider/start", (c) => {
  const provider = getProvider(c.req.param("provider"));
  if (!provider) return c.redirect(`${WEB_ORIGIN}/login?sso_error=unknown_provider`);

  const state = randomUrlToken();
  const verifier = randomUrlToken(48);
  setCookie(
    c,
    TX_COOKIE,
    signTx({ provider: provider.id, state, verifier }),
    TX_COOKIE_OPTS,
  );
  return c.redirect(buildAuthUrl(provider, state, verifier));
});

// Handle the redirect back from the IdP.
app.get("/:provider/callback", async (c) => {
  const providerId = c.req.param("provider") as ProviderId;
  const provider = getProvider(providerId);
  const { ip, userAgent } = clientMeta(c);

  const fail = (reason: string) => {
    deleteCookie(c, TX_COOKIE, { path: TX_COOKIE_PATH });
    appendAudit({
      userId: null,
      action: "sso_login_failed",
      targetType: "user",
      targetId: providerId,
      after: { reason },
      ip,
      userAgent,
    });
    return c.redirect(`${WEB_ORIGIN}/login?sso_error=${encodeURIComponent(reason)}`);
  };

  if (!provider) return fail("unknown_provider");
  if (c.req.query("error")) return fail(c.req.query("error") ?? "provider_error");

  const tx = verifyTx(getCookie(c, TX_COOKIE));
  const code = c.req.query("code");
  const state = c.req.query("state");
  if (!tx || tx.provider !== providerId) return fail("bad_transaction");
  if (!code || !state || state !== tx.state) return fail("state_mismatch");

  // The one-time transaction is consumed regardless of outcome below.
  deleteCookie(c, TX_COOKIE, { path: TX_COOKIE_PATH });

  let resolved;
  try {
    const profile = await exchangeAndFetchProfile(provider, code, tx.verifier);
    resolved = resolveUser(providerId, profile, { ip, userAgent });
  } catch (err) {
    const reason = err instanceof SsoError ? err.message : "exchange_failed";
    if (!(err instanceof SsoError)) console.error("[sso]", err);
    appendAudit({
      userId: null,
      action: "sso_login_failed",
      targetType: "user",
      targetId: providerId,
      after: { reason },
      ip,
      userAgent,
    });
    return c.redirect(`${WEB_ORIGIN}/login?sso_error=${encodeURIComponent(reason)}`);
  }

  const session = createSession({ userId: resolved.user.id, ip, userAgent });
  setCookie(c, SESSION_COOKIE, session.token, {
    ...SESSION_COOKIE_OPTS,
    expires: new Date(session.expiresAt * 1000),
  });
  appendAudit({
    userId: resolved.user.id,
    action: "sso_login",
    targetType: "user",
    targetId: resolved.user.id,
    after: { provider: providerId, provisioned: resolved.provisioned },
    ip,
    userAgent,
  });
  return c.redirect(`${WEB_ORIGIN}/queue`);
});

export default app;
