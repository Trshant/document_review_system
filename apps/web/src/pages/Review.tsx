import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import type {
  AdminUser,
  Annotation,
  FindingTag,
  FingerprintRow,
  PaperlessDoc,
  ReviewBundle,
  ReviewStatus,
} from "../api/types";
import { DocumentViewer } from "../components/DocumentViewer";
import type { NewAnnotation } from "../components/annotationDraft";
import { StatusPill } from "../components/StatusPill";
import { fmtDate } from "../lib/format";
import { useApp } from "../lib/store";

const STATUS_OPTIONS: ReviewStatus[] = [
  "pending",
  "in_review",
  "flagged",
  "cleared",
  "escalated",
];

type Tab = "comments" | "tags" | "annotations" | "history";

export default function Review() {
  const { paperlessId } = useParams<{ paperlessId: string }>();
  const id = Number(paperlessId);
  const navigate = useNavigate();
  const me = useApp((s) => s.me);
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("comments");
  const [selectedAnn, setSelectedAnn] = useState<number | null>(null);

  const docQ = useQuery({
    queryKey: ["doc", id],
    queryFn: () => api<PaperlessDoc>(`/docs/${id}`),
    enabled: Number.isFinite(id),
  });
  const reviewQ = useQuery({
    queryKey: ["review", id],
    queryFn: () => api<ReviewBundle>(`/reviews/by-doc/${id}`),
    enabled: Number.isFinite(id),
  });
  const fingerprintQ = useQuery({
    queryKey: ["fingerprint", id],
    queryFn: () => api<FingerprintRow | null>(`/files/${id}/fingerprint`),
    enabled: Number.isFinite(id),
  });
  const tagsQ = useQuery({
    queryKey: ["finding-tags"],
    queryFn: () => api<FindingTag[]>("/tags"),
  });
  const usersQ = useQuery({
    queryKey: ["admin-users-lite"],
    queryFn: () => api<AdminUser[]>("/admin/users"),
    enabled: me?.role === "admin",
  });

  const patchReview = useMutation({
    mutationFn: (body: Partial<{ status: ReviewStatus; assignedTo: number | null }>) =>
      api(`/reviews/by-doc/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["review", id] });
      qc.invalidateQueries({ queryKey: ["doc", id] });
    },
  });

  const addAnn = useMutation({
    mutationFn: (a: NewAnnotation) =>
      api<Annotation>(`/reviews/by-doc/${id}/annotations`, {
        method: "POST",
        body: JSON.stringify(a),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["review", id] }),
  });

  const delAnn = useMutation({
    mutationFn: (annId: number) =>
      api(`/reviews/annotations/${annId}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["review", id] }),
  });

  const patchAnn = useMutation({
    mutationFn: ({ annId, note }: { annId: number; note: string }) =>
      api(`/reviews/annotations/${annId}`, {
        method: "PATCH",
        body: JSON.stringify({ note }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["review", id] }),
  });

  const addComment = useMutation({
    mutationFn: (body: string) =>
      api(`/reviews/by-doc/${id}/comments`, {
        method: "POST",
        body: JSON.stringify({ body }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["review", id] }),
  });

  const delComment = useMutation({
    mutationFn: (cid: number) =>
      api(`/reviews/comments/${cid}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["review", id] }),
  });

  const applyTag = useMutation({
    mutationFn: (tagId: number) =>
      api(`/reviews/by-doc/${id}/tags`, {
        method: "POST",
        body: JSON.stringify({ tagId }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["review", id] }),
  });

  const removeTag = useMutation({
    mutationFn: (tagId: number) =>
      api(`/reviews/by-doc/${id}/tags/${tagId}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["review", id] }),
  });

  if (!Number.isFinite(id)) return <div className="container">Bad document id</div>;
  if (docQ.isLoading || reviewQ.isLoading) {
    return <div className="container muted">Loading…</div>;
  }
  if (docQ.error || reviewQ.error) {
    return (
      <div className="container">
        <div className="banner">{(docQ.error || reviewQ.error)?.message}</div>
      </div>
    );
  }

  const doc = docQ.data!;
  const bundle = reviewQ.data!;
  const fingerprint = fingerprintQ.data;
  const mismatch = fingerprint?.mismatchCount && fingerprint.mismatchCount > 0;

  return (
    <div className="container" style={{ paddingBottom: 0 }}>
      <div style={{ marginBottom: 10, display: "flex", alignItems: "center", gap: 12 }}>
        <button className="btn" onClick={() => navigate("/queue")}>← Queue</button>
        <div style={{ fontWeight: 600 }}>{doc.title || `#${doc.id}`}</div>
        <StatusPill status={bundle.review.status} />
        <span className="muted">added {new Date(doc.added).toLocaleDateString()}</span>
        <span className="spacer" />
        <select
          className="select"
          style={{ width: 160 }}
          value={bundle.review.status}
          onChange={(e) => patchReview.mutate({ status: e.target.value as ReviewStatus })}
        >
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        {me?.role === "admin" && (
          <select
            className="select"
            style={{ width: 200 }}
            value={bundle.review.assignedTo ?? ""}
            onChange={(e) =>
              patchReview.mutate({
                assignedTo: e.target.value === "" ? null : Number(e.target.value),
              })
            }
          >
            <option value="">Unassigned</option>
            {(usersQ.data ?? []).map((u) => (
              <option key={u.id} value={u.id}>{u.displayName}</option>
            ))}
          </select>
        )}
      </div>

      {mismatch && (
        <div className="banner">
          ⚠ Fingerprint mismatch detected — the file in Paperless changed since first
          ingest. Mismatch count: {fingerprint?.mismatchCount}.
        </div>
      )}

      <div className="review-layout">
        <div className="viewer-pane">
          <DocumentViewer
            doc={doc}
            annotations={bundle.annotations}
            onCreate={(a) => addAnn.mutate(a)}
            onSelect={(annId) => setSelectedAnn(annId)}
            selectedId={selectedAnn}
          />
        </div>
        <div className="right-pane">
          <div className="tabs">
            {(["comments", "tags", "annotations", "history"] as Tab[]).map((t) => (
              <button
                key={t}
                className={tab === t ? "active" : ""}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="tab-body">
            {tab === "comments" && (
              <CommentsTab
                comments={bundle.comments}
                onAdd={(body) => addComment.mutate(body)}
                onDelete={(cid) => delComment.mutate(cid)}
                myId={me?.id ?? -1}
                myRole={me?.role ?? "reviewer"}
              />
            )}
            {tab === "tags" && (
              <TagsTab
                applied={bundle.tags.map((t) => t.tag)}
                all={tagsQ.data ?? []}
                onApply={(tagId) => applyTag.mutate(tagId)}
                onRemove={(tagId) => removeTag.mutate(tagId)}
              />
            )}
            {tab === "annotations" && (
              <AnnotationsTab
                items={bundle.annotations}
                selectedId={selectedAnn}
                onSelect={setSelectedAnn}
                onDelete={(aid) => delAnn.mutate(aid)}
                onSetNote={(annId, note) => patchAnn.mutate({ annId, note })}
                canDelete={(authorId) =>
                  me?.role === "admin" || me?.id === authorId
                }
              />
            )}
            {tab === "history" && <HistoryTab paperlessId={id} reviewId={bundle.review.id} />}
          </div>
        </div>
      </div>
    </div>
  );
}

function CommentsTab({
  comments,
  onAdd,
  onDelete,
  myId,
  myRole,
}: {
  comments: ReviewBundle["comments"];
  onAdd: (body: string) => void;
  onDelete: (id: number) => void;
  myId: number;
  myRole: string;
}) {
  const [text, setText] = useState("");
  return (
    <div className="col">
      <textarea
        placeholder="Add a comment…"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button
          className="btn primary"
          disabled={!text.trim()}
          onClick={() => {
            onAdd(text);
            setText("");
          }}
        >
          Comment
        </button>
      </div>
      <div>
        {comments.length === 0 && <div className="muted">No comments yet.</div>}
        {comments.map((c) => (
          <div key={c.comment.id} className="comment">
            <div className="head">
              <span>
                {c.author.displayName} · {fmtDate(c.comment.createdAt)}
              </span>
              {(myRole === "admin" || myId === c.author.id) && (
                <button
                  className="btn"
                  style={{ fontSize: 11, padding: "2px 6px" }}
                  onClick={() => onDelete(c.comment.id)}
                >
                  delete
                </button>
              )}
            </div>
            <div className="body">{c.comment.body}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TagsTab({
  applied,
  all,
  onApply,
  onRemove,
}: {
  applied: FindingTag[];
  all: FindingTag[];
  onApply: (tagId: number) => void;
  onRemove: (tagId: number) => void;
}) {
  const appliedIds = new Set(applied.map((t) => t.id));
  const candidates = all.filter((t) => !appliedIds.has(t.id));
  return (
    <div className="col">
      <div>
        <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>
          Applied tags
        </div>
        {applied.length === 0 && <div className="muted">None</div>}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {applied.map((t) => (
            <span
              key={t.id}
              className="chip"
              style={{ borderColor: t.color, color: t.color }}
            >
              {t.name}
              <span className="x" onClick={() => onRemove(t.id)}>×</span>
            </span>
          ))}
        </div>
      </div>
      <div>
        <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>
          Apply finding tag
        </div>
        {candidates.length === 0 && (
          <div className="muted">
            All defined tags are applied. Admins can manage the taxonomy from /admin.
          </div>
        )}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {candidates.map((t) => (
            <button
              key={t.id}
              className="btn"
              onClick={() => onApply(t.id)}
              style={{ borderColor: t.color, color: t.color }}
            >
              + {t.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function AnnotationsTab({
  items,
  selectedId,
  onSelect,
  onDelete,
  onSetNote,
  canDelete,
}: {
  items: Annotation[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  onDelete: (id: number) => void;
  onSetNote: (id: number, note: string) => void;
  canDelete: (authorId: number) => boolean;
}) {
  if (items.length === 0) {
    return <div className="muted">No annotations yet. Drag a box on the document to add one.</div>;
  }
  return (
    <div className="col">
      {items.map((a) => (
        <div
          key={a.id}
          className="card"
          style={{
            padding: 10,
            outline: selectedId === a.id ? "2px solid var(--accent)" : undefined,
            cursor: "pointer",
          }}
          onClick={() => onSelect(a.id)}
        >
          <div className="muted" style={{ fontSize: 12 }}>
            page {a.page} · {fmtDate(a.createdAt)}
          </div>
          <NoteEditor note={a.note ?? ""} onSave={(note) => onSetNote(a.id, note)} />
          {canDelete(a.authorId) && (
            <div style={{ marginTop: 6, textAlign: "right" }}>
              <button
                className="btn"
                style={{ fontSize: 11, padding: "2px 6px" }}
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(a.id);
                }}
              >
                delete
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function NoteEditor({ note, onSave }: { note: string; onSave: (note: string) => void }) {
  const [val, setVal] = useState(note);
  const dirty = val !== note;
  return (
    <div className="col" style={{ marginTop: 6 }}>
      <textarea
        placeholder="Note…"
        value={val}
        onChange={(e) => setVal(e.target.value)}
      />
      {dirty && (
        <div style={{ textAlign: "right" }}>
          <button className="btn primary" onClick={() => onSave(val)}>
            Save
          </button>
        </div>
      )}
    </div>
  );
}

function HistoryTab({ paperlessId, reviewId }: { paperlessId: number; reviewId: number }) {
  const me = useApp((s) => s.me);
  const q = useQuery({
    queryKey: ["history", paperlessId, reviewId],
    queryFn: () =>
      api<{ entry: any; actor: any }[]>(
        `/audit?target_type=review&target_id=${reviewId}&limit=200`,
      ),
    enabled: me?.role === "admin",
  });
  if (me?.role !== "admin") {
    return <div className="muted">Audit history is available to admins.</div>;
  }
  if (q.isLoading) return <div className="muted">Loading…</div>;
  if (q.isError) return <div className="banner">{(q.error as Error).message}</div>;
  const rows = q.data ?? [];
  if (rows.length === 0) return <div className="muted">No events.</div>;
  return (
    <table className="table">
      <thead>
        <tr>
          <th>When</th>
          <th>Who</th>
          <th>Action</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.entry.id} className="audit-row">
            <td>{fmtDate(r.entry.ts)}</td>
            <td>{r.actor?.displayName ?? "—"}</td>
            <td>{r.entry.action}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
