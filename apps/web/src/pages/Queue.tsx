import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { DocList, ReviewStatus } from "../api/types";
import { StatusPill } from "../components/StatusPill";

const STATUS_OPTIONS: Array<{ value: ""; label: string } | { value: ReviewStatus; label: string }> = [
  { value: "", label: "Any status" },
  { value: "pending", label: "Pending" },
  { value: "in_review", label: "In review" },
  { value: "flagged", label: "Flagged" },
  { value: "cleared", label: "Cleared" },
  { value: "escalated", label: "Escalated" },
];

export default function Queue() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ReviewStatus | "">("");
  const navigate = useNavigate();

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["docs", search],
    queryFn: () => {
      const params = new URLSearchParams();
      if (search) params.set("query", search);
      const qs = params.toString();
      return api<DocList>(qs ? `/docs?${qs}` : "/docs");
    },
  });

  const rows = (data?.results ?? []).filter((d) =>
    !statusFilter ? true : (d.review?.status ?? "pending") === statusFilter,
  );

  return (
    <div className="queue-grid">
      <div className="card filter-bar">
        <div className="col">
          <label>
            <div className="muted" style={{ fontSize: 12 }}>Search</div>
            <input
              className="input"
              placeholder="title / content"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <label>
            <div className="muted" style={{ fontSize: 12 }}>Status</div>
            <select
              className="select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as ReviewStatus | "")}
            >
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className="card queue-results" style={{ padding: 0 }}>
        {isLoading && <div style={{ padding: 16 }} className="muted">Loading…</div>}
        {isError && (
          <div style={{ padding: 16 }} className="banner">
            {(error as Error).message}
          </div>
        )}
        {!isLoading && !isError && (
          <table className="table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Added</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr
                  key={d.id}
                  className="clickable"
                  onClick={() => navigate(`/review/${d.id}`)}
                >
                  <td>
                    <div>{d.title || d.original_file_name || `#${d.id}`}</div>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {d.original_file_name ?? ""}
                    </div>
                  </td>
                  <td className="muted">
                    {new Date(d.added).toLocaleDateString()}
                  </td>
                  <td>
                    <StatusPill status={d.review?.status ?? "pending"} />
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={3} className="muted" style={{ padding: 16 }}>
                    No documents. Upload some to Paperless-ngx at{" "}
                    <a href="http://localhost:8000" target="_blank" rel="noreferrer">
                      http://localhost:8000
                    </a>.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
