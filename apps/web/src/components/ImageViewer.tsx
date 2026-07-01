import { useState } from "react";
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

export function ImageViewer({
  url,
  downloadUrl,
  downloadName,
  annotations,
  onCreate,
  onSelect,
  selectedId,
}: Props) {
  const [scale, setScale] = useState(1);
  const [loadError, setLoadError] = useState(false);
  const { containerRef, draft, handlers } = useDragRect(1, onCreate);

  return (
    <>
      <div className="viewer-controls">
        <span className="muted">image</span>
        <span className="spacer" />
        <button className="btn" onClick={() => setScale((s) => Math.max(0.25, s - 0.25))}>−</button>
        <span className="muted">{Math.round(scale * 100)}%</span>
        <button className="btn" onClick={() => setScale((s) => Math.min(4, s + 0.25))}>+</button>
        <button className="btn" onClick={() => setScale(1)}>
          Reset
        </button>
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
        <div
          className="viewer-host"
          ref={containerRef}
          {...handlers}
          style={{ transform: `scale(${scale})`, transformOrigin: "top center" }}
        >
          {loadError ? (
            <div className="banner">Failed to load image. Try “Download original”.</div>
          ) : (
            <img
              src={url}
              alt=""
              crossOrigin="use-credentials"
              draggable={false}
              onError={() => setLoadError(true)}
              style={{ display: "block", maxWidth: "min(80vw, 1200px)", userSelect: "none" }}
            />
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
