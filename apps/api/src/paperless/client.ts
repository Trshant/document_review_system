const baseUrl = (process.env.PAPERLESS_URL ?? "http://paperless-webserver:8000").replace(
  /\/+$/,
  "",
);
const token = process.env.PAPERLESS_TOKEN ?? "";

if (!token) {
  console.warn(
    "[paperless] PAPERLESS_TOKEN is empty — API requests will be rejected by Paperless.",
  );
}

function authHeaders(extra?: HeadersInit): Headers {
  const h = new Headers(extra);
  h.set("Authorization", `Token ${token}`);
  h.set("Accept", "application/json");
  return h;
}

async function get<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: authHeaders(init?.headers),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new PaperlessError(res.status, `${path} -> ${res.status} ${body.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

export class PaperlessError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export interface PaperlessListResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface PaperlessDocument {
  id: number;
  title: string;
  content: string;
  created: string;
  modified: string;
  added: string;
  archive_serial_number: number | null;
  original_file_name: string | null;
  archived_file_name: string | null;
  mime_type?: string;
  tags: number[];
  correspondent: number | null;
  document_type: number | null;
}

export interface PaperlessTag {
  id: number;
  name: string;
  colour?: number;
  color?: string;
}

export interface PaperlessCorrespondent {
  id: number;
  name: string;
}

export interface PaperlessDocumentType {
  id: number;
  name: string;
}

export const paperless = {
  listDocuments(params: URLSearchParams) {
    const qs = params.toString();
    return get<PaperlessListResponse<PaperlessDocument>>(
      `/api/documents/?${qs}`,
    );
  },
  getDocument(id: number) {
    return get<PaperlessDocument>(`/api/documents/${id}/`);
  },
  listTags() {
    return get<PaperlessListResponse<PaperlessTag>>(`/api/tags/?page_size=10000`);
  },
  listCorrespondents() {
    return get<PaperlessListResponse<PaperlessCorrespondent>>(
      `/api/correspondents/?page_size=10000`,
    );
  },
  listDocumentTypes() {
    return get<PaperlessListResponse<PaperlessDocumentType>>(
      `/api/document_types/?page_size=10000`,
    );
  },
  async fetchFile(
    id: number,
    kind: "preview" | "download" | "thumb",
  ): Promise<Response> {
    const res = await fetch(`${baseUrl}/api/documents/${id}/${kind}/`, {
      headers: authHeaders(),
    });
    if (!res.ok) {
      throw new PaperlessError(res.status, `fetch ${kind} ${id} -> ${res.status}`);
    }
    return res;
  },
};
