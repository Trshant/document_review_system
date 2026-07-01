import { useState } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import type { AdminUser, AuditEntry, FindingTag } from "../api/types";
import { fmtDate } from "../lib/format";

export default function Admin() {
  return (
    <div className="container">
      <div style={{ display: "flex", gap: 16, marginBottom: 14 }}>
        <NavLink to="users" className={({ isActive }) => (isActive ? "active" : "")}>
          Users
        </NavLink>
        <NavLink to="tags" className={({ isActive }) => (isActive ? "active" : "")}>
          Finding tags
        </NavLink>
        <NavLink to="audit" className={({ isActive }) => (isActive ? "active" : "")}>
          Audit log
        </NavLink>
      </div>
      <Routes>
        <Route path="users" element={<Users />} />
        <Route path="tags" element={<Tags />} />
        <Route path="audit" element={<AuditLog />} />
        <Route path="*" element={<Navigate to="users" replace />} />
      </Routes>
    </div>
  );
}

function Users() {
  const qc = useQueryClient();
  const usersQ = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => api<AdminUser[]>("/admin/users"),
  });
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"admin" | "reviewer">("reviewer");

  const create = useMutation({
    mutationFn: () =>
      api("/admin/users", {
        method: "POST",
        body: JSON.stringify({ email, displayName: name, password, role }),
      }),
    onSuccess: () => {
      setEmail("");
      setName("");
      setPassword("");
      setRole("reviewer");
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
  });
  const del = useMutation({
    mutationFn: (id: number) => api(`/admin/users/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-users"] }),
  });

  return (
    <div className="col">
      <div className="card">
        <div style={{ marginBottom: 8, fontWeight: 600 }}>Create user</div>
        <div className="row">
          <input className="input" placeholder="email" value={email}
            onChange={(e) => setEmail(e.target.value)} />
          <input className="input" placeholder="display name" value={name}
            onChange={(e) => setName(e.target.value)} />
          <input className="input" placeholder="password" type="password" value={password}
            onChange={(e) => setPassword(e.target.value)} />
          <select className="select" value={role} onChange={(e) => setRole(e.target.value as any)}>
            <option value="reviewer">Reviewer</option>
            <option value="admin">Admin</option>
          </select>
          <button
            className="btn primary"
            onClick={() => create.mutate()}
            disabled={!email || !name || password.length < 8}
          >
            Add
          </button>
        </div>
        {create.error && (
          <div className="banner" style={{ marginTop: 8 }}>
            {(create.error as Error).message}
          </div>
        )}
      </div>
      <div className="card" style={{ padding: 0 }}>
        <table className="table">
          <thead>
            <tr>
              <th>Email</th>
              <th>Name</th>
              <th>Role</th>
              <th>Created</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(usersQ.data ?? []).map((u) => (
              <tr key={u.id}>
                <td>{u.email}</td>
                <td>{u.displayName}</td>
                <td>{u.role}</td>
                <td className="muted">{fmtDate(u.createdAt)}</td>
                <td style={{ textAlign: "right" }}>
                  <button
                    className="btn danger"
                    style={{ fontSize: 11, padding: "2px 6px" }}
                    onClick={() => del.mutate(u.id)}
                  >
                    delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Tags() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["finding-tags"], queryFn: () => api<FindingTag[]>("/tags") });
  const [name, setName] = useState("");
  const [color, setColor] = useState("#7c3aed");
  const [category, setCategory] = useState("");

  const create = useMutation({
    mutationFn: () =>
      api("/tags", {
        method: "POST",
        body: JSON.stringify({ name, color, category: category || null }),
      }),
    onSuccess: () => {
      setName("");
      setCategory("");
      qc.invalidateQueries({ queryKey: ["finding-tags"] });
    },
  });
  const del = useMutation({
    mutationFn: (id: number) => api(`/tags/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["finding-tags"] }),
  });

  return (
    <div className="col">
      <div className="card">
        <div style={{ marginBottom: 8, fontWeight: 600 }}>Add finding tag</div>
        <div className="row">
          <input className="input" placeholder="name (e.g. privileged)" value={name}
            onChange={(e) => setName(e.target.value)} />
          <input className="input" placeholder="category (optional)" value={category}
            onChange={(e) => setCategory(e.target.value)} />
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
          <button className="btn primary" onClick={() => create.mutate()} disabled={!name}>
            Add
          </button>
        </div>
      </div>
      <div className="card" style={{ padding: 0 }}>
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Category</th>
              <th>Color</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(q.data ?? []).map((t) => (
              <tr key={t.id}>
                <td>
                  <span className="chip" style={{ borderColor: t.color, color: t.color }}>
                    {t.name}
                  </span>
                </td>
                <td className="muted">{t.category ?? "—"}</td>
                <td className="muted">{t.color}</td>
                <td style={{ textAlign: "right" }}>
                  <button
                    className="btn danger"
                    style={{ fontSize: 11, padding: "2px 6px" }}
                    onClick={() => del.mutate(t.id)}
                  >
                    delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AuditLog() {
  const [action, setAction] = useState("");
  const [targetType, setTargetType] = useState("");
  const q = useQuery({
    queryKey: ["audit", action, targetType],
    queryFn: () => {
      const p = new URLSearchParams();
      if (action) p.set("action", action);
      if (targetType) p.set("target_type", targetType);
      p.set("limit", "200");
      return api<AuditEntry[]>(`/audit?${p.toString()}`);
    },
  });
  return (
    <div className="col">
      <div className="card">
        <div className="row">
          <input
            className="input"
            placeholder="action (LIKE, e.g. view% or fingerprint_mismatch)"
            value={action}
            onChange={(e) => setAction(e.target.value)}
          />
          <input
            className="input"
            placeholder="target_type (document / review / annotation / …)"
            value={targetType}
            onChange={(e) => setTargetType(e.target.value)}
          />
        </div>
      </div>
      <div className="card" style={{ padding: 0 }}>
        <table className="table">
          <thead>
            <tr>
              <th>ID</th>
              <th>When</th>
              <th>Who</th>
              <th>Action</th>
              <th>Target</th>
              <th>Before / After</th>
            </tr>
          </thead>
          <tbody>
            {(q.data ?? []).map((r) => (
              <tr key={r.entry.id} className="audit-row">
                <td>{r.entry.id}</td>
                <td>{fmtDate(r.entry.ts)}</td>
                <td>{r.actor?.displayName ?? "system"}</td>
                <td>{r.entry.action}</td>
                <td>{r.entry.targetType} {r.entry.targetId}</td>
                <td style={{ maxWidth: 360, overflow: "hidden", textOverflow: "ellipsis" }}>
                  {[r.entry.beforeJson, r.entry.afterJson].filter(Boolean).join(" → ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
