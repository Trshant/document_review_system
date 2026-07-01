export type ReviewStatus =
  | "pending"
  | "in_review"
  | "flagged"
  | "cleared"
  | "escalated";

export interface Me {
  id: number;
  email: string;
  displayName: string;
  role: "admin" | "reviewer";
}

export interface DocumentReview {
  id: number;
  paperlessDocId: number;
  status: ReviewStatus;
  assignedTo: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface PaperlessDoc {
  id: number;
  title: string;
  content: string;
  created: string;
  modified: string;
  added: string;
  original_file_name: string | null;
  archived_file_name: string | null;
  mime_type?: string;
  tags: number[];
  correspondent: number | null;
  document_type: number | null;
  review: DocumentReview | null;
}

export interface DocList {
  count: number;
  next: string | null;
  previous: string | null;
  results: PaperlessDoc[];
}

export interface CommentRow {
  comment: {
    id: number;
    reviewId: number;
    authorId: number;
    parentId: number | null;
    body: string;
    createdAt: number;
  };
  author: { id: number; displayName: string; email: string };
}

export interface FindingTag {
  id: number;
  name: string;
  color: string;
  category: string | null;
}

export interface ReviewTagRow {
  tag: FindingTag;
  appliedBy: number;
  appliedAt: number;
}

export interface Annotation {
  id: number;
  reviewId: number;
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  note: string | null;
  authorId: number;
  createdAt: number;
}

export interface ReviewBundle {
  review: DocumentReview;
  comments: CommentRow[];
  tags: ReviewTagRow[];
  annotations: Annotation[];
}

export interface FingerprintRow {
  paperlessDocId: number;
  sha256: string;
  firstSeenAt: number;
  lastVerifiedAt: number;
  mismatchCount: number;
}

export interface AuditEntry {
  entry: {
    id: number;
    ts: number;
    userId: number | null;
    action: string;
    targetType: string;
    targetId: string | null;
    beforeJson: string | null;
    afterJson: string | null;
    ip: string | null;
    userAgent: string | null;
  };
  actor: { id: number; email: string; displayName: string } | null;
}

export interface AdminUser {
  id: number;
  email: string;
  displayName: string;
  role: "admin" | "reviewer";
  createdAt: number;
}
