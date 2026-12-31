import { open, save } from "@tauri-apps/plugin-dialog";
import {
  exportMdToTempPdf,
  readUserPdfBytes,
  writeUserLongImageBytes,
} from "../api";
import {
  blobToBase64,
  canvasToLongImageBlob,
  formatFromSavePath,
  pdfBase64ToBytes,
  pdfBytesToLongCanvas,
  type LongImageFormat,
} from "./pdfToLongPng";

function stemName(name: string): string {
  return name.replace(/\.(md|markdown|txt|pdf|png|jpg|jpeg)$/i, "") || "export";
}

async function convertPdfPathToCanvas(
  pdfPath: string,
  onPage?: (page: number, total: number) => void,
): Promise<HTMLCanvasElement> {
  const b64 = await readUserPdfBytes(pdfPath);
  return pdfBytesToLongCanvas(pdfBase64ToBytes(b64), onPage);
}

async function saveLongImageCanvas(
  canvas: HTMLCanvasElement,
  defaultName: string,
): Promise<{ status: "ok"; format: LongImageFormat } | "cancelled"> {
  const path = await save({
    filters: [
      { name: "JPEG 图片", extensions: ["jpg", "jpeg"] },
      { name: "PNG 图片", extensions: ["png"] },
    ],
    defaultPath: `${stemName(defaultName)}.jpg`,
  });
  if (!path) return "cancelled";
  const chosen = formatFromSavePath(path);
  const blob = await canvasToLongImageBlob(canvas, chosen.format);
  await writeUserLongImageBytes(chosen.path, await blobToBase64(blob));
  return { status: "ok", format: chosen.format };
}

/** 当前 Markdown → 临时 PDF → 长图（默认 JPG，可选 PNG）。 */
export async function exportMarkdownToLongPng(args: {
  markdown: string;
  defaultName: string;
  docAbs?: string | null;
  onWorkStart?: () => void;
  onPage?: (page: number, total: number) => void;
}): Promise<{ status: "ok"; format: LongImageFormat } | "cancelled"> {
  args.onWorkStart?.();
  const pdfPath = await exportMdToTempPdf(args.markdown, args.docAbs ?? null);
  const canvas = await convertPdfPathToCanvas(pdfPath, args.onPage);
  return saveLongImageCanvas(canvas, args.defaultName);
}

/** 选择外部 PDF 并转成长图（默认 JPG，可选 PNG）。 */
export async function convertPickedPdfToLongPng(args: {
  onWorkStart?: () => void;
  onPage?: (page: number, total: number) => void;
}): Promise<{ status: "ok"; format: LongImageFormat } | "cancelled"> {
  const picked = await open({
    multiple: false,
    filters: [{ name: "PDF", extensions: ["pdf"] }],
  });
  if (!picked || Array.isArray(picked)) return "cancelled";
  args.onWorkStart?.();
  const canvas = await convertPdfPathToCanvas(picked, args.onPage);
  const base = picked.replace(/\\/g, "/").split("/").pop() ?? "export.pdf";
  return saveLongImageCanvas(canvas, base);
}
