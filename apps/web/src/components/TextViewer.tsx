import { useEffect, useState } from "react";
import type { Annotation } from "../api/types";
import { useDragRect, type NewAnnotation } from "./annotationDraft";
import { RectOverlay } from "./RectOverlay";

interface Props {
  url: string;
  downloadUrl?: string;
  downloadName?: string;
  annotations: Annotation[];
  onCreate?: (a: NewAnnotation) => void;
  onSelect?: (id: number) => void;
  selectedId?: number | null;
}

export function TextViewer({
  url,
  downloadUrl,
  downloadName,
  annotations,
  onCreate,
  onSelect,
  selectedId,
}: Props) {
  const [text, setText] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [wrap, setWrap] = useState(true);
  const { containerRef, draft, handlers } = useDragRect(1, onCreate);

  useEffect(() => {
    let cancelled = false;
    setText(null);
    setErr(null);
    fetch(url, { credentials: "include" })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const t = await r.text();
        if (!cancelled) setText(t);
      })
      .catch((e: Error) => {
        if (!cancelled) setErr(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  return (
    <>
      <div className="viewer-controls">
        <span className="muted">text</span>
        <span className="spacer" />
        <label className="muted" style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <input type="checkbox" checked={wrap} onChange={(e) => setWrap(e.target.checked)} />
          wrap
        </label>
        {downloadUrl && (
          <a className="btn" href={downloadUrl} download={downloadName} style={{ marginLeft: 8 }}>
            Download original
          </a>
        )}
      </div>
      <div className="viewer-scroll">
        <div className="viewer-host" ref={containerRef} {...handlers}>
          {err && <div className="banner">Failed to load text: {err}</div>}
          {text === null && !err && <div className="muted">Loading…</div>}
          {text !== null && (
            <pre
              style={{
                margin: 0,
                padding: 16,
                background: "#0e1430",
                color: "#e6e9f4",
                whiteSpace: wrap ? "pre-wrap" : "pre",
                wordBreak: wrap ? "break-word" : "normal",
                fontFamily: "ui-monospace, SFMono-Regular, monospace",
                fontSize: 13,
                lineHeight: 1.5,
                minWidth: "min(80vw, 1000px)",
                maxWidth: "min(80vw, 1000px)",
                userSelect: "text",
              }}
            >
              {text}
            </pre>
          )}
          <RectOverlay
            page={1}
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
