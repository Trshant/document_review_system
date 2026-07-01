import { useRef, useState, type MouseEvent } from "react";

export interface NewAnnotation {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function useDragRect(
  page: number,
  onCreate?: (a: NewAnnotation) => void,
) {
  const [draft, setDraft] = useState<NewAnnotation | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  function relCoords(e: MouseEvent) {
    const host = containerRef.current;
    if (!host) return null;
    const rect = host.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    return { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) };
  }

  const onMouseDown = (e: MouseEvent) => {
    if (!onCreate) return;
    const c = relCoords(e);
    if (!c) return;
    dragStartRef.current = c;
    setDraft({ page, x: c.x, y: c.y, w: 0, h: 0 });
  };

  const onMouseMove = (e: MouseEvent) => {
    if (!dragStartRef.current) return;
    const c = relCoords(e);
    if (!c) return;
    const s = dragStartRef.current;
    setDraft({
      page,
      x: Math.min(s.x, c.x),
      y: Math.min(s.y, c.y),
      w: Math.abs(c.x - s.x),
      h: Math.abs(c.y - s.y),
    });
  };

  const onMouseUp = () => {
    if (draft && draft.w > 0.005 && draft.h > 0.005 && onCreate) onCreate(draft);
    dragStartRef.current = null;
    setDraft(null);
  };

  const onMouseLeave = () => {
    dragStartRef.current = null;
    setDraft(null);
  };

  return {
    containerRef,
    draft,
    handlers: { onMouseDown, onMouseMove, onMouseUp, onMouseLeave },
  };
}
