import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { userIdentities, users, type User } from "../db/schema";
import { appendAudit } from "../audit";

export type ProviderId = "google" | "microsoft" | "github";

export interface ProviderConfig {
  id: ProviderId;
  label: string;
  authUrl: string;
  tokenUrl: string;
  scope: string;
  usePkce: boolean;
  clientId: string;
  clientSecret: string;
}

const MS_TENANT = process.env.MICROSOFT_TENANT ?? "common";

/**
 * A provider is "enabled" only when both its client id and secret are set in the
 * environment. Everything downstream (the /providers list, /start, /callback) is
 * gated on this, so an unconfigured provider is simply invisible.
 */
export function getProviders(): Record<ProviderId, ProviderConfig | null> {
  const google =
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? {
          id: "google" as const,
          label: "Google",
          authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
          tokenUrl: "https://oauth2.googleapis.com/token",
          scope: "openid email profile",
          usePkce: true,
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        }
      : null;

  const microsoft =
    process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET
      ? {
          id: "microsoft" as const,
          label: "Microsoft",
          authUrl: `https://login.microsoftonline.com/${MS_TENANT}/oauth2/v2.0/authorize`,
          tokenUrl: `https://login.microsoftonline.com/${MS_TENANT}/oauth2/v2.0/token`,
          scope: "openid email profile",
          usePkce: true,
          clientId: process.env.MICROSOFT_CLIENT_ID,
          clientSecret: process.env.MICROSOFT_CLIENT_SECRET,
        }
      : null;

  const github =
    process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET
      ? {
          id: "github" as const,
          label: "GitHub",
          authUrl: "https://github.com/login/oauth/authorize",
          tokenUrl: "https://github.com/login/oauth/access_token",
          scope: "read:user user:email",
          // GitHub OAuth Apps do not support PKCE; rely on state + client_secret.
          usePkce: false,
          clientId: process.env.GITHUB_CLIENT_ID,
          clientSecret: process.env.GITHUB_CLIENT_SECRET,
        }
      : null;

  return { google, microsoft, github };
}

export function getProvider(id: string): ProviderConfig | null {
  const p = getProviders()[id as ProviderId];
  return p ?? null;
}

const API_PUBLIC_URL = process.env.API_PUBLIC_URL ?? "http://localhost:3000";

export function redirectUri(provider: ProviderId): string {
  return `${API_PUBLIC_URL}/api/auth/sso/${provider}/callback`;
}

// --- PKCE / state helpers -------------------------------------------------

function b64url(buf: Buffer): string {
  return buf.toString("base64url");
}

export function randomUrlToken(bytes = 32): string {
  return b64url(randomBytes(bytes));
}

export function pkceChallenge(verifier: string): string {
  return b64url(createHash("sha256").update(verifier).digest());
}

const SECRET = process.env.SESSION_SECRET ?? "insecure-dev-secret";

/**
 * The pending-transaction cookie carries the CSRF `state`, the PKCE verifier and
 * the provider across the redirect to the IdP and back. It is HMAC-signed so a
 * client cannot forge or tamper with it; it never leaves this server's origin.
 */
export interface SsoTx {
  provider: ProviderId;
  state: string;
  verifier: string;
}

export function signTx(tx: SsoTx): string {
  const payload = b64url(Buffer.from(JSON.stringify(tx)));
  const mac = b64url(createHmac("sha256", SECRET).update(payload).digest());
  return `${payload}.${mac}`;
}

export function verifyTx(value: string | undefined): SsoTx | null {
  if (!value) return null;
  const dot = value.lastIndexOf(".");
  if (dot < 0) return null;
  const payload = value.slice(0, dot);
  const mac = value.slice(dot + 1);
  const expected = b64url(createHmac("sha256", SECRET).update(payload).digest());
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const tx = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (tx && typeof tx.state === "string" && typeof tx.verifier === "string") {
      return tx as SsoTx;
    }
  } catch {}
  return null;
}

// --- Authorization URL ----------------------------------------------------

export function buildAuthUrl(
  p: ProviderConfig,
  state: string,
  verifier: string,
): string {
  const params = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: redirectUri(p.id),
    response_type: "code",
    scope: p.scope,
    state,
  });
  if (p.usePkce) {
    params.set("code_challenge", pkceChallenge(verifier));
    params.set("code_challenge_method", "S256");
  }
  if (p.id === "microsoft") params.set("response_mode", "query");
  return `${p.authUrl}?${params.toString()}`;
}

// --- Token exchange + profile --------------------------------------------

export interface Profile {
  providerUserId: string;
  email: string | null;
  name: string | null;
}

function decodeJwtClaims(jwt: string): Record<string, unknown> | null {
  const parts = jwt.split(".");
  if (parts.length < 2) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

/**
 * Exchange the authorization code for tokens and normalize the provider's
 * profile into {providerUserId, email, name}. For the OIDC providers (Google,
 * Microsoft) we read the id_token claims — it was returned directly from the
 * token endpoint over TLS, so it is trusted without a separate JWKS fetch.
 */
export async function exchangeAndFetchProfile(
  p: ProviderConfig,
  code: string,
  verifier: string,
): Promise<Profile> {
  const form = new URLSearchParams({
    client_id: p.clientId,
    client_secret: p.clientSecret,
    code,
    grant_type: "authorization_code",
    redirect_uri: redirectUri(p.id),
  });
  if (p.usePkce) form.set("code_verifier", verifier);

  const tokenRes = await fetch(p.tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: form.toString(),
  });
  if (!tokenRes.ok) {
    throw new Error(`token_exchange_failed:${tokenRes.status}`);
  }
  const token = (await tokenRes.json()) as {
    access_token?: string;
    id_token?: string;
    error?: string;
  };
  if (token.error || !token.access_token) {
    throw new Error(`token_exchange_failed:${token.error ?? "no_access_token"}`);
  }

  if (p.id === "github") {
    return fetchGithubProfile(token.access_token);
  }

  // Google / Microsoft: prefer id_token claims.
  const claims = token.id_token ? decodeJwtClaims(token.id_token) : null;
  if (claims) {
    const sub = (claims.sub ?? claims.oid) as string | undefined;
    // Never trust an email the IdP explicitly flags as unverified — it could be
    // used to link into an existing local account (e.g. an admin's). A missing
    // claim is treated as trusted (Azure AD org emails often omit it).
    const emailUnverified =
      claims.email_verified === false || claims.email_verified === "false";
    const rawEmail =
      emailUnverified
        ? null
        : ((claims.email as string | undefined) ??
          (claims.preferred_username as string | undefined) ??
          null);
    const email = rawEmail;
    const name =
      (claims.name as string | undefined) ??
      (claims.given_name as string | undefined) ??
      null;
    if (sub) {
      return { providerUserId: String(sub), email: normalizeEmail(email), name };
    }
  }
  throw new Error("profile_missing_subject");
}

function normalizeEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const trimmed = email.trim().toLowerCase();
  return trimmed.includes("@") ? trimmed : null;
}

async function fetchGithubProfile(accessToken: string): Promise<Profile> {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "paperless-review-sso",
  };
  const userRes = await fetch("https://api.github.com/user", { headers });
  if (!userRes.ok) throw new Error(`github_user_failed:${userRes.status}`);
  const user = (await userRes.json()) as {
    id: number;
    login: string;
    name: string | null;
    email: string | null;
  };

  let email = normalizeEmail(user.email);
  if (!email) {
    // Primary email is often private; the user:email scope exposes it here.
    const emailRes = await fetch("https://api.github.com/user/emails", { headers });
    if (emailRes.ok) {
      const emails = (await emailRes.json()) as Array<{
        email: string;
        primary: boolean;
        verified: boolean;
      }>;
      const primary = emails.find((e) => e.primary && e.verified);
      const anyVerified = emails.find((e) => e.verified);
      email = normalizeEmail((primary ?? anyVerified)?.email);
    }
  }

  return {
    providerUserId: String(user.id),
    email,
    name: user.name ?? user.login,
  };
}

// --- User resolution ------------------------------------------------------

export interface ResolveResult {
  user: User;
  provisioned: boolean;
  linked: boolean;
}

function allowedDomains(): string[] | null {
  const raw = process.env.ALLOWED_SSO_DOMAINS?.trim();
  if (!raw) return null;
  return raw
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
}

export class SsoError extends Error {}

/**
 * Map an IdP profile onto a local user:
 *  1. Existing identity (provider + subject) -> that user.
 *  2. Existing user with the same email -> link a new identity to it.
 *  3. Otherwise auto-provision a reviewer (JIT), gated by ALLOWED_SSO_DOMAINS.
 */
export function resolveUser(
  provider: ProviderId,
  profile: Profile,
  audit: { ip: string | null; userAgent: string | null },
): ResolveResult {
  const existingIdentity = db
    .select()
    .from(userIdentities)
    .where(
      and(
        eq(userIdentities.provider, provider),
        eq(userIdentities.providerUserId, profile.providerUserId),
      ),
    )
    .get();

  if (existingIdentity) {
    const user = db
      .select()
      .from(users)
      .where(eq(users.id, existingIdentity.userId))
      .get();
    if (user) return { user, provisioned: false, linked: false };
  }

  if (!profile.email) {
    throw new SsoError("no_email");
  }

  const domains = allowedDomains();
  if (domains) {
    const domain = profile.email.split("@")[1] ?? "";
    if (!domains.includes(domain)) throw new SsoError("domain_not_allowed");
  }

  // Link to an existing local account matched by email.
  const byEmail = db
    .select()
    .from(users)
    .where(eq(users.email, profile.email))
    .get();
  if (byEmail) {
    db.insert(userIdentities)
      .values({
        userId: byEmail.id,
        provider,
        providerUserId: profile.providerUserId,
        email: profile.email,
      })
      .run();
    appendAudit({
      userId: byEmail.id,
      action: "link_identity",
      targetType: "user",
      targetId: byEmail.id,
      after: { provider, providerUserId: profile.providerUserId },
      ip: audit.ip,
      userAgent: audit.userAgent,
    });
    return { user: byEmail, provisioned: false, linked: true };
  }

  // JIT provision a new reviewer. Password hash is empty: these accounts have no
  // local password and cannot log in via the password form.
  const created = db
    .insert(users)
    .values({
      email: profile.email,
      passwordHash: "",
      displayName: profile.name ?? profile.email,
      role: "reviewer",
    })
    .returning()
    .get();
  db.insert(userIdentities)
    .values({
      userId: created.id,
      provider,
      providerUserId: profile.providerUserId,
      email: profile.email,
    })
    .run();
  appendAudit({
    userId: created.id,
    action: "create_user",
    targetType: "user",
    targetId: created.id,
    after: {
      email: created.email,
      role: created.role,
      via: `sso:${provider}`,
    },
    ip: audit.ip,
    userAgent: audit.userAgent,
  });
  return { user: created, provisioned: true, linked: true };
}
