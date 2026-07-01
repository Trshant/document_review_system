import { useEffect } from "react";
import { Navigate, NavLink, Route, Routes, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "./api/client";
import type { Me } from "./api/types";
import { useApp } from "./lib/store";
import Login from "./pages/Login";
import Queue from "./pages/Queue";
import Review from "./pages/Review";
import Admin from "./pages/Admin";

export default function App() {
  const me = useApp((s) => s.me);
  const setMe = useApp((s) => s.setMe);
  const navigate = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: ["me"],
    queryFn: () => api<Me>("/auth/me"),
    retry: false,
  });

  useEffect(() => {
    if (data) setMe(data);
  }, [data, setMe]);

  if (isLoading) return null;

  if (!me && !data) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  const logout = async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
    }
    setMe(null);
    navigate("/login", { replace: true });
  };

  return (
    <div className="app">
      <div className="topbar">
        <div className="brand">PAPERLESS REVIEW</div>
        <nav>
          <NavLink to="/queue" className={({ isActive }) => (isActive ? "active" : "")}>
            Queue
          </NavLink>
          {me?.role === "admin" && (
            <NavLink to="/admin" className={({ isActive }) => (isActive ? "active" : "")}>
              Admin
            </NavLink>
          )}
        </nav>
        <div className="user">
          {me?.displayName} ({me?.role}){" "}
          <button className="btn" onClick={logout} style={{ marginLeft: 8 }}>
            Log out
          </button>
        </div>
      </div>
      <Routes>
        <Route path="/queue" element={<Queue />} />
        <Route path="/review/:paperlessId" element={<Review />} />
        <Route path="/admin/*" element={<Admin />} />
        <Route path="*" element={<Navigate to="/queue" replace />} />
      </Routes>
    </div>
  );
}
