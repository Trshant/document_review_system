import type { Annotation } from "../api/types";
import type { NewAnnotation } from "./annotationDraft";

interface Props {
  page: number;
  annotations: Annotation[];
  draft: NewAnnotation | null;
  selectedId?: number | null;
  onSelect?: (id: number) => void;
}

export function RectOverlay({ page, annotations, draft, selectedId, onSelect }: Props) {
  const items = annotations.filter((a) => a.page === page);
  return (
    <div className="annotation-overlay">
      {items.map((a) => (
        <div
          key={a.id}
          className="annotation-rect"
          title={a.note ?? ""}
          style={{
            left: `${a.x * 100}%`,
            top: `${a.y * 100}%`,
            width: `${a.w * 100}%`,
            height: `${a.h * 100}%`,
            outline: selectedId === a.id ? "2px solid #7c83ff" : undefined,
            background: hexToRgba(a.color, 0.28),
            borderColor: a.color,
          }}
          onMouseDown={(e) => {
            e.stopPropagation();
            onSelect?.(a.id);
          }}
        />
      ))}
      {draft && (
        <div
          className="annotation-rect draft"
          style={{
            left: `${draft.x * 100}%`,
            top: `${draft.y * 100}%`,
            width: `${draft.w * 100}%`,
            height: `${draft.h * 100}%`,
          }}
        />
      )}
    </div>
  );
}

function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
