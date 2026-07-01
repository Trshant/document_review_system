import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api/client";
import type { Me } from "../api/types";
import { useApp } from "../lib/store";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const setMe = useApp((s) => s.setMe);
  const qc = useQueryClient();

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
      </form>
    </div>
  );
}
