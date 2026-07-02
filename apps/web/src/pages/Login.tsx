import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError, ssoStartUrl } from "../api/client";
import type { Me } from "../api/types";
import { useApp } from "../lib/store";

interface SsoProvider {
  id: string;
  label: string;
}

const SSO_ERRORS: Record<string, string> = {
  domain_not_allowed: "Your email domain is not permitted to sign in.",
  no_email: "The provider did not share a verified email address.",
  state_mismatch: "Sign-in expired or was tampered with. Please try again.",
  bad_transaction: "Sign-in session was lost. Please try again.",
  unknown_provider: "That sign-in provider is not configured.",
  exchange_failed: "Could not complete sign-in with the provider.",
  provider_error: "The provider reported an error.",
};

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [providers, setProviders] = useState<SsoProvider[]>([]);
  const navigate = useNavigate();
  const setMe = useApp((s) => s.setMe);
  const qc = useQueryClient();

  useEffect(() => {
    api<SsoProvider[]>("/auth/sso/providers")
      .then(setProviders)
      .catch(() => setProviders([]));
    const ssoError = new URLSearchParams(window.location.search).get("sso_error");
    if (ssoError) {
      setErr(SSO_ERRORS[ssoError] ?? "Single sign-on failed.");
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const me = await api<Me>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setMe(me);
      qc.setQueryData(["me"], me);
      navigate("/queue", { replace: true });
    } catch (e) {
      if (e instanceof ApiError) setErr(e.message);
      else setErr("login_failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form onSubmit={submit}>
        <h1>Paperless Review</h1>
        <label>
          <div className="muted" style={{ fontSize: 12 }}>Email</div>
          <input
            className="input"
            type="email"
            value={email}
            autoFocus
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          <div className="muted" style={{ fontSize: 12 }}>Password</div>
          <input
            className="input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {err && <div className="banner">{err}</div>}
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? "..." : "Log in"}
        </button>

        {providers.length > 0 && (
          <>
            <div className="sso-divider"><span>or</span></div>
            <div className="sso-buttons">
              {providers.map((p) => (
                <a key={p.id} className="btn sso-btn" href={ssoStartUrl(p.id)}>
                  Continue with {p.label}
                </a>
              ))}
            </div>
          </>
        )}
      </form>
    </div>
  );
}
