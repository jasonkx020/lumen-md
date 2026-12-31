import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import workerSrc from "pdfjs-dist/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = workerSrc;

const PDF_DPI = 72;
const TARGET_DPI = 144;
const MAX_CANVAS = 16384;
const MAX_PAGES = 200;
const MIN_SCALE = 0.4;
const JPEG_QUALITY = 0.92;

export type LongImageFormat = "jpeg" | "png";

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result ?? "");
      const i = s.indexOf(",");
      resolve(i >= 0 ? s.slice(i + 1) : s);
    };
    reader.onerror = () => reject(new Error("读取长图失败"));
    reader.readAsDataURL(blob);
  });
}

export function pdfBase64ToBytes(b64: string): Uint8Array {
  return decodeBase64(b64);
}

function isPasswordError(e: unknown): boolean {
  const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  return /password|encrypted|PasswordException/i.test(msg);
}

type PageSize = { w: number; h: number };

async function pageSizesAtScale(
  pdf: Awaited<ReturnType<typeof getDocument>["promise"]>,
  scale: number,
): Promise<PageSize[]> {
  const sizes: PageSize[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const vp = page.getViewport({ scale });
    sizes.push({ w: Math.ceil(vp.width), h: Math.ceil(vp.height) });
  }
  return sizes;
}

function layout(sizes: PageSize[]): { width: number; height: number } {
  let width = 1;
  let height = 0;
  for (const s of sizes) {
    width = Math.max(width, s.w);
    height += s.h;
  }
  return { width, height };
}

export function formatFromSavePath(path: string): {
  path: string;
  format: LongImageFormat;
} {
  const lower = path.toLowerCase();
  if (lower.endsWith(".png")) return { path, format: "png" };
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
    return { path, format: "jpeg" };
  }
  return { path: `${path}.jpg`, format: "jpeg" };
}

export async function canvasToLongImageBlob(
  canvas: HTMLCanvasElement,
  format: LongImageFormat,
): Promise<Blob> {
  const mime = format === "png" ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob | null>((resolve) => {
    if (format === "jpeg") canvas.toBlob(resolve, mime, JPEG_QUALITY);
    else canvas.toBlob(resolve, mime);
  });
  if (!blob) {
    throw new Error(format === "png" ? "生成 PNG 失败" : "生成 JPEG 失败");
  }
  return blob;
}

/** 将 PDF 各页纵向拼成一张长图画布。 */
export async function pdfBytesToLongCanvas(
  bytes: Uint8Array,
  onPage?: (page: number, total: number) => void,
): Promise<HTMLCanvasElement> {
  const loadingTask = getDocument({
    data: bytes,
    disableRange: true,
    disableStream: true,
    useSystemFonts: true,
  });
  let pdf;
  try {
    pdf = await loadingTask.promise;
  } catch (e) {
    await loadingTask.destroy().catch(() => undefined);
    if (isPasswordError(e)) {
      throw new Error("无法打开加密 PDF");
    }
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`无法解析 PDF：${msg}`);
  }

  try {
    const total = pdf.numPages;
    if (total < 1) throw new Error("PDF 没有可渲染的页面");
    if (total > MAX_PAGES) {
      throw new Error(`PDF 页数过多（${total}），无法生成长图`);
    }

    let scale = TARGET_DPI / PDF_DPI;
    let sizes = await pageSizesAtScale(pdf, scale);
    let { width, height } = layout(sizes);
    if (width > MAX_CANVAS || height > MAX_CANVAS) {
      const fit = Math.min(MAX_CANVAS / width, MAX_CANVAS / height);
      scale *= fit;
      if (scale < MIN_SCALE) {
        throw new Error("页数过多或页面过大，无法拼成一张长图");
      }
      sizes = await pageSizesAtScale(pdf, scale);
      ({ width, height } = layout(sizes));
      if (width > MAX_CANVAS || height > MAX_CANVAS) {
        throw new Error("页数过多或页面过大，无法拼成一张长图");
      }
    }

    const out = document.createElement("canvas");
    out.width = width;
    out.height = height;
    const ctx = out.getContext("2d");
    if (!ctx) throw new Error("无法创建画布");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    let y = 0;
    for (let i = 1; i <= total; i++) {
      onPage?.(i, total);
      const page = await pdf.getPage(i);
      const vp = page.getViewport({ scale });
      const pageCanvas = document.createElement("canvas");
      pageCanvas.width = Math.max(1, Math.ceil(vp.width));
      pageCanvas.height = Math.max(1, Math.ceil(vp.height));
      const pageCtx = pageCanvas.getContext("2d");
      if (!pageCtx) throw new Error("无法创建画布");
      void pageCtx;
      await page.render({
        canvas: pageCanvas,
        viewport: vp,
      }).promise;
      ctx.drawImage(pageCanvas, 0, y);
      y += pageCanvas.height;
    }

    return out;
  } finally {
    await pdf.cleanup();
    await loadingTask.destroy();
  }
}
