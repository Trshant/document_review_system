import { useMemo, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import type { Annotation } from "../api/types";
import { useDragRect, type NewAnnotation } from "./annotationDraft";
import { RectOverlay } from "./RectOverlay";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

interface Props {
  url: string;
  downloadUrl?: string;
  downloadName?: string;
  annotations: Annotation[];
  onCreate?: (a: NewAnnotation) => void;
  onSelect?: (id: number) => void;
  selectedId?: number | null;
}

export function PdfViewer({
  url,
  downloadUrl,
  downloadName,
  annotations,
  onCreate,
  onSelect,
  selectedId,
}: Props) {
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(1);
  const [scale, setScale] = useState(1.2);
  const { containerRef, draft, handlers } = useDragRect(page, onCreate);
  const fileSrc = useMemo(() => ({ url, withCredentials: true }), [url]);

  return (
    <>
      <div className="viewer-controls">
        <button className="btn" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
          ◀
        </button>
        <span className="muted">
          {page} / {numPages || "—"}
        </span>
        <button
          className="btn"
          disabled={page >= numPages}
          onClick={() => setPage((p) => Math.min(numPages, p + 1))}
        >
          ▶
        </button>
        <span className="spacer" />
        <button className="btn" onClick={() => setScale((s) => Math.max(0.5, s - 0.2))}>−</button>
        <span className="muted">{Math.round(scale * 100)}%</span>
        <button className="btn" onClick={() => setScale((s) => Math.min(3, s + 0.2))}>+</button>
        {downloadUrl && (
          <a
            className="btn"
            href={downloadUrl}
            download={downloadName}
            style={{ marginLeft: 8 }}
          >
            Download original
          </a>
        )}
      </div>
      <div className="viewer-scroll">
        <div className="viewer-host" ref={containerRef} {...handlers}>
          <Document
            file={fileSrc}
            onLoadSuccess={({ numPages }) => setNumPages(numPages)}
            loading={<div className="muted">Loading PDF…</div>}
            error={<div className="banner">Failed to load PDF.</div>}
          >
            <Page pageNumber={page} scale={scale} renderAnnotationLayer={false} />
          </Document>
          <RectOverlay
            page={page}
            annotations={annotations}
            draft={draft}
            selectedId={selectedId}
            onSelect={onSelect}
          />
        </div>
      </div>
    </>
  );
}
