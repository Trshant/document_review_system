import type { Annotation, PaperlessDoc } from "../api/types";
import { fileUrl } from "../api/client";
import { PdfViewer } from "./PdfViewer";
import { ImageViewer } from "./ImageViewer";
import { TextViewer } from "./TextViewer";
import type { NewAnnotation } from "./annotationDraft";

const BROWSER_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/bmp",
  "image/svg+xml",
]);

function isBrowserImage(mime: string, name: string): boolean {
  if (BROWSER_IMAGE_MIMES.has(mime)) return true;
  return /\.(jpe?g|png|gif|webp|bmp|svg)$/.test(name);
}

function isPlainText(mime: string, name: string): boolean {
  if (mime.startsWith("text/")) return true;
  return /\.(txt|md|csv|tsv|log|json|ya?ml|xml|html?)$/.test(name);
}

interface Props {
  doc: PaperlessDoc;
  annotations: Annotation[];
  onCreate?: (a: NewAnnotation) => void;
  onSelect?: (id: number) => void;
  selectedId?: number | null;
}

export function DocumentViewer({ doc, annotations, onCreate, onSelect, selectedId }: Props) {
  const downloadUrl = fileUrl(doc.id, "download");
  const downloadName = doc.original_file_name ?? `document-${doc.id}`;
  const mime = (doc.mime_type ?? "").toLowerCase();
  const name = (doc.original_file_name ?? "").toLowerCase();

  const shared = { annotations, onCreate, onSelect, selectedId, downloadUrl, downloadName };

  if (isBrowserImage(mime, name)) {
    return <ImageViewer url={downloadUrl} {...shared} />;
  }
  if (isPlainText(mime, name)) {
    return <TextViewer url={fileUrl(doc.id, "preview")} {...shared} />;
  }
  return <PdfViewer url={fileUrl(doc.id, "preview")} {...shared} />;
}
