import { openUrl } from "@tauri-apps/plugin-opener";
import { invoke } from "@tauri-apps/api/core";
import {
  extractOutline,
  findHeadingByAnchor,
  type OutlineHeading,
} from "../markdown/extractOutline";

export type ResolveDocLinkResult = {
  kind: "anchor" | "local" | "external" | "missing" | "denied";
  rel_path: string | null;
  abs_path: string | null;
  exists: boolean;
  open_url: string | null;
  message: string | null;
};

export type LinkOpenHandlers = {
  markdown: string;
  baseRel?: string | null;
  baseAbs?: string | null;
  onAnchor: (heading: OutlineHeading) => void;
  onOpenLocal: (opts: {
    relPath?: string;
    absPath?: string;
  }) => void | Promise<void>;
  onStatus: (msg: string) => void;
};

export async function resolveDocLink(args: {
  href: string;
  baseRel?: string | null;
  baseAbs?: string | null;
}): Promise<ResolveDocLinkResult> {
  return invoke("resolve_doc_link", {
    href: args.href,
    baseRel: args.baseRel ?? null,
    baseAbs: args.baseAbs ?? null,
  });
}

function isAppOriginHost(host: string): boolean {
  const h = host.toLowerCase();
  return (
    h === "localhost" ||
    h === "127.0.0.1" ||
    h === "tauri.localhost" ||
    h.endsWith(".localhost")
  );
}

/** 真实外链（可开系统浏览器）；应用源上的伪路径不算。 */
export function isRealExternalHref(href: string): boolean {
  const t = href.trim();
  if (!/^https?:\/\//i.test(t) && !/^mailto:/i.test(t)) return false;
  if (/^mailto:/i.test(t)) return true;
  try {
    const u = new URL(t);
    return !isAppOriginHost(u.hostname);
  } catch {
    return false;
  }
}

/** 应用内相对/本地路径；含被 WebView 解析成 tauri/localhost 的伪外链。 */
export function looksLikeLocalDocHref(href: string): boolean {
  const t = href.trim();
  if (!t || t === "#") return false;
  if (t.startsWith("#")) return false;
  if (/^(mailto:|tel:)/i.test(t)) return false;
  if (/^https?:\/\//i.test(t)) {
    try {
      return isAppOriginHost(new URL(t).hostname);
    } catch {
      return false;
    }
  }
  if (/^file:/i.test(t)) return true;
  // 相对路径、盘符路径、UNC
  return true;
}

/** 把 WebView 解析出的伪绝对 URL 还原成可供 resolve_doc_link 使用的路径。 */
export function normalizeDocHref(href: string): string {
  const t = href.trim();
  if (!t) return t;
  if (!/^https?:\/\//i.test(t)) return t;
  try {
    const u = new URL(t);
    if (!isAppOriginHost(u.hostname)) return t;
    let path = decodeURIComponent(u.pathname || "");
    // URL pathname 总是以 / 开头；还原相对路径时去掉多余前导斜杠
    // 保留 Windows 盘符：/C:/foo → C:/foo
    if (/^\/[a-zA-Z]:[\\/]/.test(path)) {
      path = path.slice(1);
    } else if (path.startsWith("/")) {
      // /docs/tech/database.md → docs/tech/database.md（相对工作区）
      path = path.replace(/^\/+/, "");
    }
    return path + (u.hash || "");
  } catch {
    return t;
  }
}

function anchorHrefFromEl(n: HTMLElement): string {
  return (
    n.getAttribute("data-lumen-href") ||
    n.getAttribute("href") ||
    n.dataset.href ||
    n.getAttribute("data-link") ||
    ""
  );
}

/** 处理文档内链接：锚点 → 本地 md → http(s) 浏览器。 */
export async function handleDocLinkClick(
  href: string,
  handlers: LinkOpenHandlers,
): Promise<void> {
  const raw = href.trim();
  if (!raw || raw === "#") return;

  if (raw.startsWith("#")) {
    const headings = extractOutline(handlers.markdown);
    const hit = findHeadingByAnchor(headings, raw);
    if (hit) {
      handlers.onAnchor(hit);
      handlers.onStatus(`跳转到「${hit.text}」`);
    } else {
      handlers.onStatus(`未找到锚点: ${raw}`);
    }
    return;
  }

  const trimmed = normalizeDocHref(raw);
  if (!trimmed || trimmed === "#") return;

  // 绝不开系统浏览器的：相对路径 / file: / tauri.localhost 伪外链
  if (!isRealExternalHref(trimmed) && looksLikeLocalDocHref(raw)) {
    let result: ResolveDocLinkResult;
    try {
      result = await resolveDocLink({
        href: trimmed,
        baseRel: handlers.baseRel,
        baseAbs: handlers.baseAbs,
      });
    } catch (e) {
      handlers.onStatus(`链接解析失败: ${e}`);
      return;
    }

    if (result.kind === "local") {
      await handlers.onOpenLocal({
        relPath: result.rel_path ?? undefined,
        absPath: result.abs_path ?? undefined,
      });
      handlers.onStatus(
        `已打开本地文档 ${result.rel_path ?? result.abs_path ?? ""}`,
      );
      return;
    }
    if (result.kind === "denied") {
      handlers.onStatus(result.message ?? "链接路径被拒绝");
      return;
    }
    handlers.onStatus(result.message ?? `未找到本地文档: ${trimmed}`);
    return;
  }

  if (trimmed.startsWith("#")) {
    const headings = extractOutline(handlers.markdown);
    const hit = findHeadingByAnchor(headings, trimmed);
    if (hit) handlers.onAnchor(hit);
    return;
  }

  let result: ResolveDocLinkResult;
  try {
    result = await resolveDocLink({
      href: trimmed,
      baseRel: handlers.baseRel,
      baseAbs: handlers.baseAbs,
    });
  } catch (e) {
    handlers.onStatus(`链接解析失败: ${e}`);
    return;
  }

  switch (result.kind) {
    case "anchor": {
      const headings = extractOutline(handlers.markdown);
      const hit = findHeadingByAnchor(headings, trimmed);
      if (hit) handlers.onAnchor(hit);
      break;
    }
    case "local":
      await handlers.onOpenLocal({
        relPath: result.rel_path ?? undefined,
        absPath: result.abs_path ?? undefined,
      });
      handlers.onStatus(
        `已打开本地文档 ${result.rel_path ?? result.abs_path ?? ""}`,
      );
      break;
    case "external": {
      const url = result.open_url ?? trimmed;
      // 双保险：应用源伪 URL 绝不 openUrl
      if (!isRealExternalHref(url)) {
        handlers.onStatus(`未找到本地文档: ${normalizeDocHref(url)}`);
        break;
      }
      try {
        await openUrl(url);
        handlers.onStatus(`已在浏览器打开`);
      } catch (e) {
        handlers.onStatus(`打开浏览器失败: ${e}`);
      }
      break;
    }
    case "missing":
      handlers.onStatus(result.message ?? `未找到本地文档: ${trimmed}`);
      break;
    case "denied":
      handlers.onStatus(result.message ?? "链接路径被拒绝");
      break;
    default:
      handlers.onStatus(`无法处理链接: ${trimmed}`);
  }
}

export function findAnchorFromEvent(target: EventTarget | null): string | null {
  let el = target as HTMLElement | null;
  while (el && el !== document.body) {
    if (el.tagName === "A") {
      const href = anchorHrefFromEl(el);
      return href && href !== "#" ? href : href || null;
    }
    el = el.parentElement;
  }
  return null;
}

/** 支持 Shadow DOM（块级 HTML 预览）：从 composedPath 取真实 <a>。 */
export function findAnchorFromMouseEvent(e: Event): string | null {
  const path = typeof e.composedPath === "function" ? e.composedPath() : [];
  for (const n of path) {
    if (!(n instanceof HTMLElement) || n.tagName !== "A") continue;
    const href = anchorHrefFromEl(n);
    if (href && href !== "#") return href;
    if (href) return href;
  }
  return findAnchorFromEvent(e.target);
}
