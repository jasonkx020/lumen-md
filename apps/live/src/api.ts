export type FileEntry = {
  name: string;
  rel_path: string;
  is_dir: boolean;
};

export type OpenFileResult = {
  mode: "workspace" | "standalone";
  workspace_root: string | null;
  rel_path: string | null;
  abs_path: string | null;
  content: string;
};

import { invoke } from "@tauri-apps/api/core";

export async function openWorkspace(path: string): Promise<string> {
  return invoke("open_workspace", { path });
}

export async function getWorkspaceRoot(): Promise<string | null> {
  return invoke("get_workspace_root");
}

export async function listDir(rel = ""): Promise<FileEntry[]> {
  return invoke("list_dir", { rel });
}

export async function fsRead(rel: string): Promise<string> {
  return invoke("fs_read", { rel });
}

export async function fsWrite(rel: string, content: string): Promise<void> {
  return invoke("fs_write", { rel, content });
}

export async function fsCreate(rel: string): Promise<void> {
  return invoke("fs_create", { rel });
}

export type FileStatResult = {
  exists: boolean;
  mtimeMs: number;
  size: number;
};

export async function fsStat(rel: string): Promise<FileStatResult> {
  return invoke("fs_stat", { rel });
}

export async function fsStatAbs(path: string): Promise<FileStatResult> {
  return invoke("fs_stat_abs", { path });
}

export async function openAbsoluteFile(path: string): Promise<OpenFileResult> {
  return invoke("open_absolute_file", { path });
}

/** 排空待打开队列（冷启动命令行 + 二次实例推入的路径）。 */
export async function takeStartupFiles(): Promise<string[]> {
  return invoke("take_startup_files");
}

export async function fsWriteAbs(path: string, content: string): Promise<void> {
  return invoke("fs_write_abs", { path, content });
}

export async function registerAndWriteAbs(
  path: string,
  content: string,
): Promise<string> {
  return invoke("register_and_write_abs", { path, content });
}

export type ResolveDocLinkResult = {
  kind: "anchor" | "local" | "external" | "missing" | "denied";
  rel_path: string | null;
  abs_path: string | null;
  exists: boolean;
  open_url: string | null;
  message: string | null;
};

export async function resolveDocLinkApi(args: {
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

export type PaperLayout = "fluid" | "a4";
export type PaperStyle = "document" | "homework" | "exam";

export type SettingsView = {
  htmlEnabled: boolean;
  platform: string;
  model: string;
  hasKey: boolean;
  keyHint: string | null;
  baseUrl: string;
  theme: string;
  requiresApiKey: boolean;
  supportsMultimodal: boolean;
  recent: { path: string; kind: string }[];
  focusMode: boolean;
  typewriterMode: boolean;
  assetMode: string;
  assetsDir: string;
  userCss: string;
  restoreLastFolder: boolean;
  lastFolder: string | null;
  paperLayout: PaperLayout;
  paperStyle: PaperStyle;
  examHeaderEnabled: boolean;
  examSealEnabled: boolean;
  examSchool: string;
  examTitle: string;
  paperMarginTop: number;
  paperMarginRight: number;
  paperMarginBottom: number;
  paperMarginLeft: number;
  /** 各 AI 能力是否直接替换选区（缺省 true） */
  aiReplaceByCapability: Record<string, boolean>;
};

export async function settingsGet(): Promise<SettingsView> {
  return invoke("settings_get");
}

export async function settingsSet(args: {
  htmlEnabled?: boolean;
  platform?: string;
  model?: string;
  apiKey?: string | null;
  theme?: string;
  baseUrl?: string | null;
  focusMode?: boolean;
  typewriterMode?: boolean;
  multimodalEnabled?: boolean;
  assetMode?: string;
  assetsDir?: string;
  userCss?: string | null;
  restoreLastFolder?: boolean;
  paperLayout?: PaperLayout;
  paperStyle?: PaperStyle;
  examHeaderEnabled?: boolean;
  examSealEnabled?: boolean;
  examSchool?: string;
  examTitle?: string;
  paperMarginTop?: number;
  paperMarginRight?: number;
  paperMarginBottom?: number;
  paperMarginLeft?: number;
  aiReplaceByCapability?: Record<string, boolean>;
}): Promise<SettingsView> {
  return invoke("settings_set", {
    req: {
      htmlEnabled: args.htmlEnabled ?? null,
      platform: args.platform ?? null,
      model: args.model ?? null,
      apiKey: args.apiKey ?? null,
      theme: args.theme ?? null,
      baseUrl: args.baseUrl ?? null,
      focusMode: args.focusMode ?? null,
      typewriterMode: args.typewriterMode ?? null,
      multimodalEnabled: args.multimodalEnabled ?? null,
      assetMode: args.assetMode ?? null,
      assetsDir: args.assetsDir ?? null,
      userCss: args.userCss ?? null,
      restoreLastFolder: args.restoreLastFolder ?? null,
      paperLayout: args.paperLayout ?? null,
      paperStyle: args.paperStyle ?? null,
      examHeaderEnabled: args.examHeaderEnabled ?? null,
      examSealEnabled: args.examSealEnabled ?? null,
      examSchool: args.examSchool ?? null,
      examTitle: args.examTitle ?? null,
      paperMarginTop: args.paperMarginTop ?? null,
      paperMarginRight: args.paperMarginRight ?? null,
      paperMarginBottom: args.paperMarginBottom ?? null,
      paperMarginLeft: args.paperMarginLeft ?? null,
      aiReplaceByCapability: args.aiReplaceByCapability ?? null,
    },
  });
}

export async function settingsClearKey(): Promise<SettingsView> {
  return invoke("settings_clear_key");
}

export async function llmTest(): Promise<string> {
  return invoke("llm_test");
}

export async function exportMdToDocx(
  markdown: string,
  path: string,
  docAbs?: string | null,
  imageOverrides?: Record<string, string> | null,
): Promise<void> {
  return invoke("export_md_to_docx", {
    markdown,
    path,
    docAbs: docAbs ?? null,
    imageOverrides: imageOverrides ?? null,
  });
}

/** 返回转换模式：github-html | libreoffice | word | html-fallback */
export async function exportMdToPdf(
  markdown: string,
  path: string,
  docAbs?: string | null,
): Promise<string> {
  return invoke("export_md_to_pdf", {
    markdown,
    path,
    docAbs: docAbs ?? null,
  });
}

export async function exportMdToHtml(
  markdown: string,
  path: string,
  docAbs?: string | null,
): Promise<void> {
  return invoke("export_md_to_html", {
    markdown,
    path,
    docAbs: docAbs ?? null,
  });
}

export async function exportMdToTempPdf(
  markdown: string,
  docAbs?: string | null,
): Promise<string> {
  return invoke("export_md_to_temp_pdf", {
    markdown,
    docAbs: docAbs ?? null,
  });
}

export async function readUserPdfBytes(path: string): Promise<string> {
  return invoke("read_user_pdf_bytes", { path });
}

export async function writeUserLongImageBytes(
  path: string,
  bytesBase64: string,
): Promise<void> {
  return invoke("write_user_long_image_bytes", { path, bytesBase64 });
}

export async function markdownToHtmlString(
  markdown: string,
  docAbs?: string | null,
): Promise<string> {
  return invoke("markdown_to_html_string", {
    markdown,
    docAbs: docAbs ?? null,
  });
}

export type SearchHit = {
  relPath: string;
  line: number;
  preview: string;
};

export async function workspaceSearch(
  query: string,
  maxHits?: number,
): Promise<SearchHit[]> {
  return invoke("workspace_search", {
    query,
    maxHits: maxHits ?? 100,
  });
}

export async function llmComplete(args: {
  system: string;
  user: string;
  temperature?: number;
  /** data URL 或 http(s) URL，最多 3 张 */
  images?: string[];
}): Promise<string> {
  return invoke("llm_complete", {
    system: args.system,
    user: args.user,
    temperature: args.temperature ?? null,
    images: args.images?.length ? args.images : null,
  });
}

export type UpdateCheckResult = {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  downloadUrl: string;
  releaseName?: string | null;
};

export async function checkForUpdate(
  currentVersion: string,
): Promise<UpdateCheckResult> {
  return invoke("check_for_update", { currentVersion });
}

export type FeedbackKind = "bug" | "idea" | "other";

export async function submitFeedback(args: {
  kind: FeedbackKind;
  body: string;
  contact?: string;
  appVersion: string;
}): Promise<void> {
  return invoke("submit_feedback", {
    kind: args.kind,
    body: args.body,
    contact: args.contact ?? null,
    appVersion: args.appVersion,
  });
}
