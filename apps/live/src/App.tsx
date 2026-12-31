import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { getVersion } from "@tauri-apps/api/app";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import {
  checkForUpdate,
  fsRead,
  fsStat,
  fsStatAbs,
  fsWrite,
  fsWriteAbs,
  openAbsoluteFile,
  openWorkspace,
  registerAndWriteAbs,
  settingsGet,
  settingsSet,
  takeStartupFiles,
  markdownToHtmlString,
  type PaperLayout,
  type PaperStyle,
  type SettingsView,
  type UpdateCheckResult,
} from "./api";
import type { AiCapabilityId, AiMode } from "./ai/capabilities";
import { runAiCapability } from "./ai/runAi";
import {
  DEFAULT_THEME,
  parseThemeId,
  themeIdFromAction,
  themeIsDark,
  type ThemeId,
} from "./theme/androidStudio";
import {
  AiContextMenu,
  type InsertMenuAction,
} from "./components/AiContextMenu";
import {
  AiDiffModal,
  type AiDiffPreview,
} from "./components/AiDiffModal";
import { AiPanel, type AiPanelHandle } from "./components/AiPanel";
import { CrepeEditor, type CrepeEditorHandle } from "./components/CrepeEditor";
import { ExamPaperChrome } from "./components/ExamPaperChrome";
import { setHtmlAssetDocAbs } from "./markdown/htmlAssetContext";
import { rewriteHtmlImgSrcs } from "./markdown/rewriteHtmlAssets";
import { FileTree } from "./components/FileTree";
import {
  MenuBar,
  Outline,
  type MenuAction,
} from "./components/MenuBar";
import { runFormatAction } from "./components/editorCommands";
import { FeedbackModal } from "./components/FeedbackModal";
import { LlmSettingsModal } from "./components/LlmSettingsModal";
import { PrivacyModal } from "./components/PrivacyModal";
import { SettingsModal } from "./components/SettingsModal";
import { TipAuthorModal } from "./components/TipAuthorModal";
import { UpdateAvailableModal } from "./components/UpdateAvailableModal";
import {
  SourceEditor,
  type SourceEditorHandle,
} from "./components/SourceEditor";
import { TabBar } from "./components/TabBar";
import { ExportProgress } from "./components/ExportProgress";
import { FindReplace } from "./components/FindReplace";
import { WorkspaceSearchModal } from "./components/WorkspaceSearchModal";
import { StructuredDocEditor } from "./components/StructuredDocEditor";
import { runExport } from "./export/runExport";
import {
  convertPickedPdfToLongPng,
  exportMarkdownToLongPng,
} from "./export/runPdfToLongPng";
import { useSimulatedProgress } from "./export/useSimulatedProgress";
import {
  findAnchorFromMouseEvent,
  handleDocLinkClick,
  looksLikeLocalDocHref,
  normalizeDocHref,
} from "./links/resolveLink";
import { extractMermaidSource } from "./diagrams/normalizeMermaidMd";
import { extractFormulaLatex } from "./formula/normalizeFormulaMd";
import {
  applyTextColorId,
  isTextColorMenuAction,
  textColorIdFromAction,
} from "./markdown/textColor";
import { normalizeIncomingMarkdown } from "./markdown/normalizeIncomingMd";
import { prepareCellInlineText } from "./markdown/tableCellSelection";
import { countWords, footnoteHintCss, nextFootnoteRef, splitFrontMatter, upsertToc } from "./chrome/docUtils";
import { importAssetPath, isImagePath, saveAssetFile } from "./assets/saveAsset";
import type { OutlineHeading } from "./markdown/extractOutline";
import {
  absKey,
  createStandaloneTab,
  createUntitledTab,
  createWorkspaceTab,
  type EditorTab,
  wsKey,
} from "./tabs";
import {
  draftToTab,
  loadDrafts,
  persistUntitledFromTabs,
  removeDraft,
} from "./drafts/draftStore";
import { TEXT_DIALOG_FILTERS } from "./textExts";
import {
  docKindFromPath,
  tabDocKind,
  usesCrepe,
} from "./docKind";
import { getEditorModule } from "./editors/registry";
import "./App.css";

const WELCOME = `# 墨见

在渲染结果里直接写作——标题、**加粗**、*斜体*、列表、表格与代码。

## 版本历史
| 版本 | 变更 |
|------|------|
| 1.0 | 初始完整设计方案 |
| 1.1 | Session 安全隔离：SessionManager、EditorFingerprint、一框一会话 |
| 1.2 | 核心模块确定为 Rust: ime-ffi、Cargo workspace、cbindgen、Tokio 冷路径 |

- 段落 → 表格，或 \`/\` → 表格，或输入 \`|3x3|\` 后空格
- \`Ctrl/⌘+S\` 保存 · \`Ctrl/⌘+/\` 切换源代码 · \`Ctrl/⌘+W\` 关闭标签
`;

function bootstrapTab(): EditorTab {
  const t = createUntitledTab(WELCOME);
  t.title = "欢迎";
  t.dirty = false;
  t.savedContent = WELCOME;
  return t;
}

export default function App() {
  const editorRef = useRef<CrepeEditorHandle>(null);
  const sourceRef = useRef<SourceEditorHandle>(null);
  const aiPanelRef = useRef<AiPanelHandle>(null);
  const markdownRef = useRef(WELCOME);
  const tabsRef = useRef<EditorTab[]>([]);
  const activeIdRef = useRef<string | null>(null);
  const handleDropPathRef = useRef<(path: string) => Promise<void>>(async () => {});
  const draftPersistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftsHydrated = useRef(false);

  const initial = bootstrapTab();
  const [tabs, setTabs] = useState<EditorTab[]>([initial]);
  const [activeId, setActiveId] = useState<string | null>(initial.id);
  const [workspaceRoot, setWorkspaceRoot] = useState<string | null>(null);
  const [markdown, setMarkdown] = useState(WELCOME);
  const [sourceMode, setSourceMode] = useState(false);
  const [showSidebar, setShowSidebar] = useState(true);
  const [showOutline, setShowOutline] = useState(true);
  const [showAiPanel, setShowAiPanel] = useState(true);
  const [theme, setTheme] = useState<ThemeId>(DEFAULT_THEME);
  const [treeKey, setTreeKey] = useState(0);
  const [status, setStatus] = useState("就绪");
  const [showSettings, setShowSettings] = useState(false);
  const [showLlmSettings, setShowLlmSettings] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [showTipAuthor, setShowTipAuthor] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [htmlEnabled, setHtmlEnabled] = useState(true);
  const [aiReplaceByCapability, setAiReplaceByCapability] = useState<
    Record<string, boolean>
  >({});
  const [hasAiKey, setHasAiKey] = useState(false);
  const [aiKeyInvalid, setAiKeyInvalid] = useState(false);
  const [supportsMultimodal, setSupportsMultimodal] = useState(false);
  const [recent, setRecent] = useState<{ path: string; kind: string }[]>([]);
  const [focusMode, setFocusMode] = useState(false);
  const [typewriterMode, setTypewriterMode] = useState(false);
  const [paperLayout, setPaperLayout] = useState<PaperLayout>("fluid");
  const [paperStyle, setPaperStyle] = useState<PaperStyle>("document");
  const [examHeaderEnabled, setExamHeaderEnabled] = useState(true);
  const [examSealEnabled, setExamSealEnabled] = useState(true);
  const [examSchool, setExamSchool] = useState("（学校名称）");
  const [examTitle, setExamTitle] = useState("（考试名称）");
  const [paperMarginTop, setPaperMarginTop] = useState(18);
  const [paperMarginRight, setPaperMarginRight] = useState(22);
  const [paperMarginBottom, setPaperMarginBottom] = useState(24);
  const [paperMarginLeft, setPaperMarginLeft] = useState(22);
  const [userCss, setUserCss] = useState("");
  const [findOpen, setFindOpen] = useState(false);
  const [findReplaceMode, setFindReplaceMode] = useState(false);
  const [wsSearchOpen, setWsSearchOpen] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMode, setAiMode] = useState<AiMode>("write");
  const [aiNote, setAiNote] = useState("");
  const [aiImages, setAiImages] = useState<string[]>([]);
  const [aiPanelStatus, setAiPanelStatus] = useState("");
  const [aiDiff, setAiDiff] = useState<AiDiffPreview | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    open: boolean;
    hasSelection: boolean;
    linkHref: string | null;
  }>({ x: 0, y: 0, open: false, hasSelection: false, linkHref: null });
  const exportProgress = useSimulatedProgress();

  tabsRef.current = tabs;
  activeIdRef.current = activeId;

  const applySettingsView = useCallback((v: SettingsView) => {
    setHtmlEnabled(v.htmlEnabled);
    setAiReplaceByCapability(v.aiReplaceByCapability ?? {});
    setHasAiKey(v.requiresApiKey ? v.hasKey : true);
    if (!v.requiresApiKey || v.hasKey) setAiKeyInvalid(false);
    setSupportsMultimodal(!!v.supportsMultimodal);
    if (!v.supportsMultimodal) {
      setAiImages([]);
    }
    if (v.theme) setTheme(parseThemeId(v.theme));
    setRecent(v.recent ?? []);
    setFocusMode(!!v.focusMode);
    setTypewriterMode(!!v.typewriterMode);
    setPaperLayout(v.paperLayout === "a4" ? "a4" : "fluid");
    setPaperStyle(
      v.paperStyle === "homework" || v.paperStyle === "exam"
        ? v.paperStyle
        : "document",
    );
    setExamHeaderEnabled(v.examHeaderEnabled !== false);
    setExamSealEnabled(v.examSealEnabled !== false);
    if (v.examSchool) setExamSchool(v.examSchool);
    if (v.examTitle) setExamTitle(v.examTitle);
    const clampMm = (n: number | undefined, d: number) => {
      const x = Number.isFinite(n) ? Math.round(n as number) : d;
      return Math.min(40, Math.max(5, x));
    };
    setPaperMarginTop(clampMm(v.paperMarginTop, 18));
    setPaperMarginRight(clampMm(v.paperMarginRight, 22));
    setPaperMarginBottom(clampMm(v.paperMarginBottom, 24));
    setPaperMarginLeft(clampMm(v.paperMarginLeft, 22));
    setUserCss(v.userCss ?? "");
  }, []);

  useEffect(() => {
    let el = document.getElementById("lumen-user-css") as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement("style");
      el.id = "lumen-user-css";
      document.head.appendChild(el);
    }
    el.textContent = `${footnoteHintCss()}\n${userCss}`;
  }, [userCss]);

  useEffect(() => {
    void settingsGet()
      .then(async (v) => {
        applySettingsView(v);
        if (v.restoreLastFolder && v.lastFolder) {
          try {
            const root = await openWorkspace(v.lastFolder);
            setWorkspaceRoot(root);
            setTreeKey((k) => k + 1);
          } catch {
            /* ignore */
          }
        }
      })
      .catch(() => {});
  }, [applySettingsView]);

  /** 启动时恢复未命名草稿，避免上次未保存内容丢失 */
  useEffect(() => {
    if (draftsHydrated.current) return;
    draftsHydrated.current = true;
    const drafts = loadDrafts();
    if (drafts.length === 0) return;
    const restored = drafts.map(draftToTab);
    tabsRef.current = restored;
    setTabs(restored);
    const first = restored[0]!;
    setActiveId(first.id);
    activeIdRef.current = first.id;
    markdownRef.current = first.content;
    setMarkdown(first.content);
    setHtmlAssetDocAbs(null);
    setStatus(`已恢复 ${restored.length} 个未保存草稿`);
    // Crepe 可能已用欢迎页初始化，下一帧写回草稿内容
    requestAnimationFrame(() => {
      editorRef.current?.setMarkdown(first.content);
    });
  }, []);

  const schedulePersistDrafts = useCallback(() => {
    if (draftPersistTimer.current) clearTimeout(draftPersistTimer.current);
    draftPersistTimer.current = setTimeout(() => {
      draftPersistTimer.current = null;
      persistUntitledFromTabs(tabsRef.current);
    }, 400);
  }, []);

  useEffect(() => {
    const flushNow = () => {
      if (draftPersistTimer.current) {
        clearTimeout(draftPersistTimer.current);
        draftPersistTimer.current = null;
      }
      const id = activeIdRef.current;
      const md =
        editorRef.current?.getMarkdown() ?? markdownRef.current;
      if (id) {
        tabsRef.current = tabsRef.current.map((t) =>
          t.id === id
            ? { ...t, content: md, dirty: md !== t.savedContent }
            : t,
        );
      }
      persistUntitledFromTabs(tabsRef.current);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flushNow();
    };
    window.addEventListener("beforeunload", flushNow);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("beforeunload", flushNow);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const applyTheme = useCallback((id: ThemeId) => {
    setTheme(id);
    void settingsSet({ theme: id }).catch(() => {
      /* 非 tauri 预览 */
    });
  }, []);

  const activeTab = tabs.find((t) => t.id === activeId) ?? null;
  const dirty = activeTab?.dirty ?? false;
  const title = activeTab?.title ?? "未命名";
  const activeRel = activeTab?.relPath ?? null;
  const activeDocKind = activeTab ? tabDocKind(activeTab) : "markdown";
  const activeEditorMod = activeTab
    ? getEditorModule(activeTab)
    : getEditorModule("markdown");
  const resolveDocAbs = useCallback(
    (tab: { absPath?: string | null; relPath?: string | null } | null | undefined) => {
      if (!tab) return null;
      if (tab.absPath) return tab.absPath;
      if (workspaceRoot && tab.relPath) {
        return `${workspaceRoot.replace(/[/\\]+$/, "")}/${tab.relPath}`.replace(
          /\//g,
          "\\",
        );
      }
      return null;
    },
    [workspaceRoot],
  );
  const activeDocAbs = resolveDocAbs(activeTab);
  const wordStats = countWords(markdown);
  const frontMatter =
    usesCrepe(activeDocKind) ? splitFrontMatter(markdown) : null;

  const currentEditorMarkdown = useCallback(() => {
    const tab = tabsRef.current.find((t) => t.id === activeIdRef.current);
    const kind = tab ? tabDocKind(tab) : "markdown";
    if (sourceMode || !usesCrepe(kind)) return markdownRef.current;
    return editorRef.current?.getMarkdown() ?? markdownRef.current;
  }, [sourceMode]);

  const flushActiveToTabs = useCallback((): EditorTab[] => {
    const id = activeIdRef.current;
    const md = currentEditorMarkdown();
    markdownRef.current = md;
    const next = tabsRef.current.map((t) => {
      if (t.id !== id) return t;
      return {
        ...t,
        content: md,
        dirty: md !== t.savedContent,
      };
    });
    tabsRef.current = next;
    setTabs(next);
    setMarkdown(md);
    schedulePersistDrafts();
    return next;
  }, [currentEditorMarkdown, schedulePersistDrafts]);

  const loadTabIntoEditor = useCallback(
    (tab: EditorTab) => {
      const kind = tabDocKind(tab);
      // 仅 Markdown 需要同步 HTML 相对资源路径；结构化/纯文本不进 Crepe
      setHtmlAssetDocAbs(usesCrepe(kind) ? resolveDocAbs(tab) : null);
      markdownRef.current = tab.content;
      setMarkdown(tab.content);
      if (usesCrepe(kind)) {
        editorRef.current?.setMarkdown(tab.content);
        setSourceMode(false);
      } else if (kind === "json" || kind === "yaml" || kind === "plain") {
        // JSON/YAML/纯文本：默认源码模式（预览与源码同一视图时可再切 Live）
        setSourceMode(true);
      } else {
        // ini 等仍默认结构化 Live
        setSourceMode(false);
      }
    },
    [resolveDocAbs],
  );

  const markDirtyFrom = useCallback(
    (md: string) => {
      markdownRef.current = md;
      setMarkdown(md);
      const id = activeIdRef.current;
      setTabs((prev) => {
        const next = prev.map((t) =>
          t.id === id
            ? { ...t, content: md, dirty: md !== t.savedContent }
            : t,
        );
        tabsRef.current = next;
        return next;
      });
      schedulePersistDrafts();
    },
    [schedulePersistDrafts],
  );

  const applyMarkdownReplace = useCallback(
    (next: string) => {
      markdownRef.current = next;
      setMarkdown(next);
      markDirtyFrom(next);
      if (!sourceMode) {
        editorRef.current?.setMarkdown(next);
      }
    },
    [markDirtyFrom, sourceMode],
  );

  const getEditorSelection = useCallback(() => {
    if (sourceMode) return sourceRef.current?.getSelection() ?? null;
    return editorRef.current?.getSelection() ?? null;
  }, [sourceMode]);

  const applyAiResult = useCallback(
    (
      text: string,
      replaceSelection: boolean,
      before?: string,
      range?: {
        from?: number;
        to?: number;
        inTableCell?: boolean;
        tableSelectionBlocked?: boolean;
        writeMode?:
          | "replace_selection"
          | "replace_document"
          | "insert_at_cursor"
          | "insert_after_selection";
      },
    ): boolean => {
      const insertMode =
        range?.writeMode === "insert_at_cursor" ||
        range?.writeMode === "insert_after_selection";
      if (insertMode) {
        const afterSel = range?.writeMode === "insert_after_selection";
        const insertOpts = afterSel ? { afterSelection: true } : undefined;
        // 与 Diff 预览共用抽取逻辑，避免前言/围栏识别不一致
        const mermaidSrc = !sourceMode ? extractMermaidSource(text) : null;
        const latexSrc =
          !sourceMode && !mermaidSrc ? extractFormulaLatex(text) : null;
        if (!sourceMode && range?.from != null && range.to != null) {
          editorRef.current?.restoreSelection(range.from, range.to);
        } else if (!sourceMode) {
          editorRef.current?.focus();
        }
        // 源码模式：afterSelection 时用字符偏移选区
        if (sourceMode && afterSel && range?.from != null && range.to != null) {
          sourceRef.current?.selectRange(range.from, range.to);
        }
        const ok = sourceMode
          ? sourceRef.current?.insertAtCursor(text, insertOpts)
          : mermaidSrc
            ? editorRef.current?.insertMermaidSourceAtCursor(
                mermaidSrc,
                insertOpts,
              )
            : latexSrc
              ? editorRef.current?.insertLatexSourceAtCursor(
                  latexSrc,
                  insertOpts,
                )
              : editorRef.current?.insertMarkdownAtCursor(text, insertOpts);
        if (ok) {
          markDirtyFrom(currentEditorMarkdown());
          return true;
        }
        return false;
      }
      if (replaceSelection) {
        if (range?.tableSelectionBlocked) {
          return false;
        }

        // Mermaid/公式：replaceRange 围栏文本常落不成可预览 code_block（Diff 能看、启用后无图）。
        // 与 insert 路径一致，直接建节点（会删掉当前选区）。
        if (!sourceMode && !range?.inTableCell) {
          const mermaidSrc = extractMermaidSource(text);
          const latexSrc = !mermaidSrc ? extractFormulaLatex(text) : null;
          if (mermaidSrc || latexSrc) {
            if (range?.from != null && range?.to != null) {
              editorRef.current?.restoreSelection(range.from, range.to);
            } else {
              editorRef.current?.focus();
            }
            const ok = mermaidSrc
              ? editorRef.current?.insertMermaidSourceAtCursor(mermaidSrc)
              : editorRef.current?.insertLatexSourceAtCursor(latexSrc!);
            if (ok) {
              markDirtyFrom(currentEditorMarkdown());
              return true;
            }
          }
        }

        // 与 insert/整篇路径一致：表外块级结果先规范化，否则 Diff 能预览、写回却不成表/图
        // 表/HTML 等再包一层空行，避免 replaceRange 落在段落中间解析失败
        const blockText = range?.inTableCell
          ? prepareCellInlineText(text)
          : (() => {
              const n = normalizeIncomingMarkdown(text).trim();
              if (!n) return text;
              if (/^\|/.test(n) || /^<(?:table|div|details)\b/i.test(n)) {
                return `\n\n${n}\n\n`;
              }
              return n;
            })();

        // 优先用保存的 from/to（对比弹窗会丢掉选区）
        if (
          !sourceMode &&
          range?.from != null &&
          range?.to != null &&
          range.from < range.to
        ) {
          const ok = editorRef.current?.replaceRangeAt(
            range.from,
            range.to,
            blockText,
          );
          if (ok) {
            markDirtyFrom(currentEditorMarkdown());
            return true;
          }
        }

        const ok = sourceMode
          ? sourceRef.current?.replaceSelection(
              // 源码模式：若原文在管道表行内，压平写回
              (() => {
                const md = markdownRef.current;
                const idx = before ? md.indexOf(before) : -1;
                if (idx >= 0) {
                  const lineStart = md.lastIndexOf("\n", idx) + 1;
                  const lineEnd = md.indexOf("\n", idx);
                  const line = md.slice(
                    lineStart,
                    lineEnd < 0 ? md.length : lineEnd,
                  );
                  if (/^\s*\|/.test(line) && line.includes("|", 1)) {
                    return prepareCellInlineText(text);
                  }
                }
                return blockText;
              })(),
            )
          : editorRef.current?.replaceSelection(blockText);
        if (ok) {
          markDirtyFrom(currentEditorMarkdown());
          return true;
        }
        // 对比弹窗会丢失选区：用原文首次匹配回退写回
        if (before) {
          const md = currentEditorMarkdown();
          const idx = md.indexOf(before);
          if (idx >= 0) {
            const lineStart = md.lastIndexOf("\n", idx) + 1;
            const lineEnd = md.indexOf("\n", idx);
            const line = md.slice(
              lineStart,
              lineEnd < 0 ? md.length : lineEnd,
            );
            const inPipeRow =
              range?.inTableCell ||
              (/^\s*\|/.test(line) && line.includes("|", 1));
            const insert = inPipeRow
              ? prepareCellInlineText(text)
              : blockText;
            const next =
              md.slice(0, idx) + insert + md.slice(idx + before.length);
            // 保留撤销栈：勿用 setMarkdown（flush 会清空 history）
            if (!sourceMode) editorRef.current?.replaceDocumentMarkdown(next);
            markDirtyFrom(next);
            return true;
          }
        }
        return false;
      }
      if (sourceMode) {
        markDirtyFrom(text);
      } else {
        // 整篇 AI 写回：replaceAll(flush=false)，可 Ctrl+Z
        editorRef.current?.replaceDocumentMarkdown(text);
        markDirtyFrom(text);
      }
      return true;
    },
    [currentEditorMarkdown, markDirtyFrom, sourceMode],
  );

  const runAi = useCallback(
    async (id: AiCapabilityId, note?: string) => {
      if (!hasAiKey || aiKeyInvalid) {
        setStatus("请先在 设置 → 大模型配置 中配置 API Key");
        setShowLlmSettings(true);
        return;
      }
      setAiBusy(true);
      setAiPanelStatus("正在请求模型…");
      const started = Date.now();
      const tick = window.setInterval(() => {
        const sec = Math.round((Date.now() - started) / 1000);
        setAiPanelStatus(`正在请求模型…（${sec}s）`);
      }, 1000);
      try {
        const md = currentEditorMarkdown();
        const liveMeta = sourceMode
          ? null
          : editorRef.current?.getSelectionMeta() ?? null;
        const sourceRange = sourceMode
          ? sourceRef.current?.getSelectionRange() ?? null
          : null;
        if (liveMeta?.tableSelectionBlocked) {
          const msg = "表内选区写回失败，请只选中同一单元格内的文字";
          setStatus(msg);
          setAiPanelStatus(msg);
          return;
        }
        // 空选区时 liveMeta.text 为 ""（仍带光标坐标）；勿用 ?? 吃掉空串
        const selection = liveMeta?.text?.trim()
          ? liveMeta.text
          : sourceRange?.text?.trim()
            ? sourceRange.text
            : getEditorSelection();
        const result = await runAiCapability({
          id,
          markdown: md,
          selection,
          note: note ?? aiNote,
          images: aiImages,
          supportsMultimodal,
          paperStyle,
          paperLayout,
          aiReplaceByCapability,
        });
        setAiDiff({
          label: result.label,
          before: result.before,
          after: result.text,
          replaceSelection: result.replaceSelection,
          writeMode: result.writeMode,
          warn: result.warn,
          from: liveMeta?.from ?? sourceRange?.from,
          to: liveMeta?.to ?? sourceRange?.to,
          inTableCell: liveMeta?.inTableCell,
          tableSelectionBlocked: liveMeta?.tableSelectionBlocked,
          // 识图：把用户附图带进 Diff，左侧展示上传图（勿渲染文档内图片）
          inputImages:
            id === "image_to_md" ? [...aiImages] : undefined,
        });
        if (id === "image_to_md") setAiImages([]);
        const msg = result.warn
          ? `待确认：${result.label}（${result.warn}）`
          : `待确认：${result.label} — 请对比后选择是否启用`;
        setStatus(msg);
        setAiPanelStatus(msg);
      } catch (e) {
        const err = String(e);
        if (/API Key|401|403|鉴权|权限/i.test(err)) {
          setAiKeyInvalid(true);
          setAiPanelStatus("Key 不可用，请重新配置");
          setStatus("API Key 无效，请到大模型配置中检查");
          setShowLlmSettings(true);
        } else {
          setAiPanelStatus(`失败: ${err}`);
          setStatus(`AI 失败: ${err}`);
        }
      } finally {
        window.clearInterval(tick);
        setAiBusy(false);
      }
    },
    [
      aiImages,
      aiKeyInvalid,
      aiNote,
      aiReplaceByCapability,
      currentEditorMarkdown,
      paperLayout,
      paperStyle,
      getEditorSelection,
      hasAiKey,
      sourceMode,
      supportsMultimodal,
    ],
  );

  const onEditorContextMenu = useCallback(
    (e: MouseEvent) => {
      e.preventDefault();
      const sel = sourceMode
        ? sourceRef.current?.getSelection() ?? null
        : editorRef.current?.getSelection() ?? null;
      let linkHref: string | null = null;
      if (!sourceMode) {
        const raw = findAnchorFromMouseEvent(e);
        if (raw && raw !== "#") {
          linkHref = looksLikeLocalDocHref(raw) ? normalizeDocHref(raw) : raw;
        } else {
          // 预览条路径（pointer-events:none 时点在父级）
          const t = e.target as HTMLElement | null;
          const preview = t?.closest?.(".link-preview, .milkdown-link-preview");
          const a = preview?.querySelector?.("a.link-display, a[href], a[data-lumen-href]") as
            | HTMLAnchorElement
            | null
            | undefined;
          if (a) {
            const stored =
              a.getAttribute("data-lumen-href") ||
              a.getAttribute("href") ||
              "";
            const text = (a.textContent || "").trim();
            const cand = stored && stored !== "#" ? stored : text;
            if (cand) {
              linkHref = looksLikeLocalDocHref(cand)
                ? normalizeDocHref(cand)
                : cand;
            }
          }
        }
      }
      setCtxMenu({
        x: e.clientX,
        y: e.clientY,
        open: true,
        hasSelection: !!sel,
        linkHref,
      });
    },
    [sourceMode],
  );

  const insertCtxImageInputRef = useRef<HTMLInputElement>(null);

  const pickAndInsertImage = useCallback(() => {
    insertCtxImageInputRef.current?.click();
  }, []);

  const onCtxImagePicked = useCallback(
    async (files: FileList | null) => {
      const file = files?.[0];
      if (!file || !file.type.includes("image")) return;
      try {
        const tab = tabsRef.current.find((t) => t.id === activeIdRef.current);
        const docAbs =
          tab?.absPath ??
          (workspaceRoot && tab?.relPath
            ? `${workspaceRoot.replace(/[/\\]+$/, "")}/${tab.relPath}`.replace(
                /\//g,
                "\\",
              )
            : null);
        const rel = await saveAssetFile(file, {
          preferredName: file.name,
          mimeHint: file.type,
          docAbs,
        });
        const alt = file.name.replace(/\.[^.]+$/, "") || "image";
        editorRef.current?.focus();
        const ok = editorRef.current?.insertImageSrc(rel, alt);
        if (!ok) {
          const md = currentEditorMarkdown();
          applyMarkdownReplace(`${md}\n\n![${alt}](${rel})\n`);
        }
        setStatus(`已插入图片 ${rel}`);
      } catch (e) {
        setStatus(`插入图片失败: ${e}`);
      } finally {
        if (insertCtxImageInputRef.current) {
          insertCtxImageInputRef.current.value = "";
        }
      }
    },
    [applyMarkdownReplace, currentEditorMarkdown, workspaceRoot],
  );

  const onEditorInsert = useCallback(
    (id: InsertMenuAction) => {
      if (sourceMode) return;
      editorRef.current?.focus();
      switch (id) {
        case "formulaInline":
          editorRef.current?.openFormulaInsert("inline");
          break;
        case "formulaBlock":
          editorRef.current?.openFormulaInsert("block");
          break;
        case "mermaid":
          editorRef.current?.insertMermaidAtCursor();
          break;
        case "table":
          runFormatAction(editorRef.current?.getCrepe() ?? null, "table");
          break;
        case "codeBlock":
          runFormatAction(editorRef.current?.getCrepe() ?? null, "codeBlock");
          break;
        case "hr":
          runFormatAction(editorRef.current?.getCrepe() ?? null, "hr");
          break;
        case "image":
          pickAndInsertImage();
          break;
        default:
          break;
      }
    },
    [pickAndInsertImage, sourceMode],
  );

  const focusTab = useCallback(
    (id: string) => {
      if (id === activeIdRef.current) return;
      flushActiveToTabs();
      const tab = tabsRef.current.find((t) => t.id === id);
      if (!tab) return;
      setActiveId(id);
      activeIdRef.current = id;
      loadTabIntoEditor(tab);
      setStatus(`已切换 ${tab.title}`);
    },
    [flushActiveToTabs, loadTabIntoEditor],
  );

  /** 打开/保存后刷新磁盘 mtime 基线，避免误报外部修改 */
  const refreshDiskBaseline = useCallback(async (tabId: string) => {
    const tab = tabsRef.current.find((t) => t.id === tabId);
    if (!tab || (!tab.relPath && !tab.absPath)) return;
    try {
      const st = tab.relPath
        ? await fsStat(tab.relPath)
        : await fsStatAbs(tab.absPath!);
      const next = tabsRef.current.map((t) =>
        t.id === tabId
          ? {
              ...t,
              diskMtimeMs: st.exists ? st.mtimeMs : null,
              diskConflict: false,
            }
          : t,
      );
      tabsRef.current = next;
      setTabs(next);
    } catch {
      /* 无工作区 / 无权限时忽略 */
    }
  }, []);

  const openOrFocusTab = useCallback(
    (tab: EditorTab) => {
      flushActiveToTabs();
      const existing = tabsRef.current.find((t) => t.key === tab.key);
      if (existing) {
        setActiveId(existing.id);
        activeIdRef.current = existing.id;
        // 脏 Tab 不强制用磁盘覆盖
        if (!existing.dirty) {
          const updated = {
            ...existing,
            content: tab.content,
            savedContent: tab.savedContent,
            dirty: false,
            diskConflict: false,
          };
          const next = tabsRef.current.map((t) =>
            t.id === existing.id ? updated : t,
          );
          tabsRef.current = next;
          setTabs(next);
          loadTabIntoEditor(updated);
          void refreshDiskBaseline(existing.id);
        } else {
          loadTabIntoEditor(existing);
        }
        setStatus(`已打开 ${existing.title}`);
        return;
      }
      // 双击/外部打开真实文件时，关掉未改动的「欢迎」页，避免仍显示内置示例
      const isRealFile = !!(tab.absPath || tab.relPath);
      const base = isRealFile
        ? tabsRef.current.filter(
            (t) =>
              !(
                t.title === "欢迎" &&
                !t.dirty &&
                !t.absPath &&
                !t.relPath
              ),
          )
        : tabsRef.current;
      const next = [...base, tab];
      tabsRef.current = next;
      setTabs(next);
      setActiveId(tab.id);
      activeIdRef.current = tab.id;
      loadTabIntoEditor(tab);
      if (isRealFile) void refreshDiskBaseline(tab.id);
      setStatus(`已打开 ${tab.title}`);
    },
    [flushActiveToTabs, loadTabIntoEditor, refreshDiskBaseline],
  );

  const closeTab = useCallback(
    (id: string) => {
      flushActiveToTabs();
      const tab = tabsRef.current.find((t) => t.id === id);
      if (!tab) return;
      if (tab.dirty) {
        const ok = window.confirm(`「${tab.title}」尚未保存，确定关闭？`);
        if (!ok) return;
      }
      const wasUntitled = !tab.relPath && !tab.absPath;
      let next = tabsRef.current.filter((t) => t.id !== id);
      if (next.length === 0) {
        next = [bootstrapTab()];
      }
      tabsRef.current = next;
      setTabs(next);
      if (wasUntitled) {
        removeDraft(id);
        persistUntitledFromTabs(next);
      }
      if (activeIdRef.current === id) {
        const fallback = next[next.length - 1]!;
        setActiveId(fallback.id);
        activeIdRef.current = fallback.id;
        loadTabIntoEditor(fallback);
      }
      setStatus(`已关闭 ${tab.title}`);
    },
    [flushActiveToTabs, loadTabIntoEditor],
  );

  /** 原生对话框关闭后恢复窗口焦点与鼠标光标（WebView2 常见丢光标）。 */
  const restoreUiAfterNativeDialog = useCallback(async () => {
    try {
      await getCurrentWindow().setFocus();
    } catch {
      /* 非 Tauri */
    }
    const prev = document.body.style.cursor;
    document.body.style.cursor = "auto";
    // 强制一帧样式刷新，避免系统光标卡在 dialog 隐藏态
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    document.body.style.cursor = prev || "";
    document.documentElement.style.cursor = "";
    if (sourceMode) sourceRef.current?.focus();
    else editorRef.current?.focus();
  }, [sourceMode]);

  const doSave = useCallback(async () => {
    flushActiveToTabs();
    const tab = tabsRef.current.find((t) => t.id === activeIdRef.current);
    if (!tab) return;
    const md = tab.content;

    try {
      if (tab.relPath) {
        await fsWrite(tab.relPath, md);
        const next = tabsRef.current.map((t) =>
          t.id === tab.id
            ? {
                ...t,
                content: md,
                savedContent: md,
                dirty: false,
                diskConflict: false,
              }
            : t,
        );
        tabsRef.current = next;
        setTabs(next);
        void refreshDiskBaseline(tab.id);
        setStatus(`已保存 ${tab.relPath}`);
        return;
      }
      if (tab.absPath) {
        await fsWriteAbs(tab.absPath, md);
        const next = tabsRef.current.map((t) =>
          t.id === tab.id
            ? {
                ...t,
                content: md,
                savedContent: md,
                dirty: false,
                diskConflict: false,
              }
            : t,
        );
        tabsRef.current = next;
        setTabs(next);
        void refreshDiskBaseline(tab.id);
        setStatus(`已保存 ${tab.title}`);
        return;
      }

      // untitled → 另存为（首次才选目录）
      const selected = await save({
        filters: [...TEXT_DIALOG_FILTERS],
        defaultPath: `${tab.title === "欢迎" ? "untitled" : tab.title}.md`,
      });
      await restoreUiAfterNativeDialog();
      if (!selected) return;
      const abs = await registerAndWriteAbs(selected, md);
      const upgraded: EditorTab = {
        ...tab,
        key: absKey(abs),
        title: abs.replace(/\\/g, "/").split("/").pop() || tab.title,
        content: md,
        savedContent: md,
        dirty: false,
        diskConflict: false,
        absPath: abs,
        relPath: undefined,
        docKind: docKindFromPath(abs),
      };
      const next = tabsRef.current.map((t) =>
        t.id === tab.id ? upgraded : t,
      );
      tabsRef.current = next;
      setTabs(next);
      removeDraft(tab.id);
      persistUntitledFromTabs(next);
      loadTabIntoEditor(upgraded);
      void refreshDiskBaseline(upgraded.id);
      setStatus(`已保存 ${upgraded.title}`);
      await restoreUiAfterNativeDialog();
    } catch (e) {
      await restoreUiAfterNativeDialog();
      setStatus(`保存失败: ${e}`);
    }
  }, [
    flushActiveToTabs,
    loadTabIntoEditor,
    refreshDiskBaseline,
    restoreUiAfterNativeDialog,
  ]);

  const openFolderDialog = useCallback(async () => {
    const selected = await open({ directory: true, multiple: false });
    if (!selected || Array.isArray(selected)) return;
    try {
      const root = await openWorkspace(selected);
      setWorkspaceRoot(root);
      setTreeKey((k) => k + 1);
      setStatus(`工作区: ${root}`);
    } catch (e) {
      setStatus(`打开文件夹失败: ${e}`);
    }
  }, []);

  const openFileDialog = useCallback(async () => {
    const selected = await open({
      multiple: false,
      filters: [...TEXT_DIALOG_FILTERS],
    });
    if (!selected || Array.isArray(selected)) return;
    try {
      const res = await openAbsoluteFile(selected);
      if (res.mode === "workspace" && res.rel_path) {
        openOrFocusTab(createWorkspaceTab(res.rel_path, res.content));
      } else if (res.abs_path) {
        // 独立文件：不 setWorkspaceRoot(parent)
        openOrFocusTab(createStandaloneTab(res.abs_path, res.content));
      }
    } catch (e) {
      setStatus(`打开文件失败: ${e}`);
    }
  }, [openOrFocusTab]);

  const openWorkspaceFile = useCallback(
    async (rel: string) => {
      const key = wsKey(rel);
      const existing = tabsRef.current.find((t) => t.key === key);
      if (existing?.dirty) {
        focusTab(existing.id);
        return;
      }
      try {
        const content = await fsRead(rel);
        openOrFocusTab(createWorkspaceTab(rel, content));
      } catch (e) {
        setStatus(`打开失败: ${e}`);
      }
    },
    [focusTab, openOrFocusTab],
  );

  const newFile = useCallback(() => {
    const tab = createUntitledTab("");
    openOrFocusTab(tab);
    persistUntitledFromTabs(tabsRef.current);
    setStatus("已新建未命名 Markdown（保存时再选择目录）");
  }, [openOrFocusTab]);

  const jumpOutline = useCallback(
    (heading: OutlineHeading) => {
      if (sourceMode) {
        sourceRef.current?.scrollToLine(heading.line);
        setStatus(`大纲 → 第 ${heading.line} 行`);
        return;
      }
      editorRef.current?.scrollToHeading(heading.index);
      setStatus(`大纲 → ${heading.text}`);
    },
    [sourceMode],
  );

  const onEditorLinkClick = useCallback(
    (href: string) => {
      const tab = tabsRef.current.find((t) => t.id === activeIdRef.current);
      void handleDocLinkClick(href, {
        markdown: currentEditorMarkdown(),
        baseRel: tab?.relPath ?? null,
        // 工作区 Tab 只有 relPath，必须拼出 abs 才能稳定解析相对链接
        baseAbs: resolveDocAbs(tab),
        onAnchor: (heading) => jumpOutline(heading),
        onOpenLocal: async ({ relPath, absPath }) => {
          if (relPath) {
            await openWorkspaceFile(relPath);
            return;
          }
          if (absPath) {
            try {
              const res = await openAbsoluteFile(absPath);
              if (res.mode === "workspace" && res.rel_path) {
                openOrFocusTab(createWorkspaceTab(res.rel_path, res.content));
              } else if (res.abs_path) {
                openOrFocusTab(createStandaloneTab(res.abs_path, res.content));
              }
            } catch (e) {
              setStatus(`打开链接失败: ${e}`);
            }
          }
        },
        onStatus: setStatus,
      });
    },
    [
      currentEditorMarkdown,
      jumpOutline,
      openOrFocusTab,
      openWorkspaceFile,
      resolveDocAbs,
    ],
  );

  const handleDropPath = useCallback(
    async (path: string) => {
      try {
        if (isImagePath(path)) {
          const tab = tabsRef.current.find((t) => t.id === activeIdRef.current);
          const docAbs =
            tab?.absPath ??
            (workspaceRoot && tab?.relPath
              ? `${workspaceRoot.replace(/[/\\]+$/, "")}/${tab.relPath}`.replace(
                  /\//g,
                  "\\",
                )
              : null);
          const rel = await importAssetPath(path, docAbs);
          const alt =
            path
              .split(/[/\\]/)
              .pop()
              ?.replace(/\.[^.]+$/, "") ?? "image";
          if (sourceMode) {
            const md = currentEditorMarkdown();
            const snippet = `\n\n![${alt}](${rel})\n`;
            applyMarkdownReplace(md + snippet);
          } else {
            const ok = editorRef.current?.insertImageSrc(rel, alt);
            if (!ok) {
              const md = currentEditorMarkdown();
              applyMarkdownReplace(`${md}\n\n![${alt}](${rel})\n`);
            }
          }
          setStatus(`已插入图片 ${rel}`);
          return;
        }
        // 非图片：优先当文件按文本打开；失败再当文件夹开工作区
        try {
          const res = await openAbsoluteFile(path);
          if (res.mode === "workspace" && res.rel_path) {
            openOrFocusTab(createWorkspaceTab(res.rel_path, res.content));
          } else if (res.abs_path) {
            openOrFocusTab(createStandaloneTab(res.abs_path, res.content));
          }
          setStatus(`已打开 ${path.split(/[/\\]/).pop() ?? path}`);
          return;
        } catch (fileErr) {
          const msg = String(fileErr);
          // 二进制等明确失败：不再误开工作区
          if (
            msg.includes("二进制") ||
            msg.includes("不是文件") ||
            msg.includes("软上限")
          ) {
            setStatus(`无法按文本打开: ${fileErr}`);
            return;
          }
        }
        const root = await openWorkspace(path);
        setWorkspaceRoot(root);
        setTreeKey((k) => k + 1);
        setStatus(`工作区: ${root}`);
      } catch (e) {
        setStatus(`拖放失败: ${e}`);
      }
    },
    [
      applyMarkdownReplace,
      currentEditorMarkdown,
      openOrFocusTab,
      sourceMode,
      workspaceRoot,
    ],
  );

  handleDropPathRef.current = handleDropPath;

  // 系统「打开方式」/ 命令行传入的文件：冷启动 + 二次实例（mount-once，经 ref 调用最新 handler）
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    const openPaths = async (paths: string[]) => {
      for (const p of paths) {
        if (disposed) return;
        const cleaned = p.trim().replace(/^["']|["']$/g, "");
        if (!cleaned) continue;
        // 非目录路径一律尝试按文本打开（未知后缀亦可；二进制由后端拒绝）
        await handleDropPathRef.current(cleaned);
      }
    };

    void (async () => {
      try {
        const startup = await takeStartupFiles();
        if (!disposed && startup.length > 0) {
          await openPaths(startup);
        }
      } catch {
        /* non-tauri */
      }
    })();

    void listen<string[]>("open-files", (event) => {
      void openPaths(event.payload ?? []);
    })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch((e) => {
        console.warn("open-files listen failed", e);
      });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const toggleSourceMode = useCallback(() => {
    const tab = tabsRef.current.find((t) => t.id === activeIdRef.current);
    const mod = tab ? getEditorModule(tab) : getEditorModule("markdown");
    if (!mod.allowToggleSource) {
      setSourceMode(true);
      setStatus("纯文本即为源码所见即所得");
      return;
    }
    if (mod.live === "structured") {
      setSourceMode((prev) => {
        if (!prev) {
          setStatus(`源代码模式 — ${mod.structuredKind?.toUpperCase() ?? mod.id}`);
          return true;
        }
        setStatus("结构化 Live 编辑");
        return false;
      });
      return;
    }
    setSourceMode((prev) => {
      if (!prev) {
        const md = editorRef.current?.getMarkdown() ?? markdownRef.current;
        markdownRef.current = md;
        setMarkdown(md);
        setStatus("源代码模式 — 可直接编辑 Markdown");
        return true;
      }
      const md = markdownRef.current;
      queueMicrotask(() => {
        editorRef.current?.setMarkdown(md);
        editorRef.current?.focus();
      });
      setStatus("Live 预览模式");
      return false;
    });
  }, []);

  const refuseNonMarkdownExport = useCallback((tab: EditorTab | undefined) => {
    if (!tab || usesCrepe(tabDocKind(tab))) return false;
    const msg =
      "导出仅支持 Markdown 文档。请先切换到 Markdown 标签后再导出。";
    setStatus(msg);
    window.alert(msg);
    return true;
  }, []);

  const doExport = useCallback(async (kind: "pdf" | "docx" | "html") => {
    const tab = tabsRef.current.find((t) => t.id === activeIdRef.current);
    if (refuseNonMarkdownExport(tab)) return;
    try {
      const md = currentEditorMarkdown();
      markdownRef.current = md;
      const labels = {
        pdf: "正在导出 PDF…",
        docx: "正在导出 Word…",
        html: "正在导出 HTML…",
      } as const;
      setStatus(labels[kind]);
      const tab = tabsRef.current.find((t) => t.id === activeIdRef.current);
      const result = await runExport({
        kind,
        markdown: md,
        defaultName: tab?.title ?? "export",
        docAbs: resolveDocAbs(tab),
        editorHost: editorRef.current?.getHost() ?? null,
        onWorkStart: () => exportProgress.start(labels[kind]),
      });
      if (result === "cancelled") {
        exportProgress.fail();
        setStatus("已取消导出");
        return;
      }
      await exportProgress.finish();
      setStatus(
        kind === "docx"
          ? "已导出 Word (.docx)"
          : kind === "html"
            ? "已导出 HTML"
            : "已导出 PDF",
      );
    } catch (e) {
      exportProgress.fail();
      setStatus(`导出失败: ${e}`);
    }
  }, [
    currentEditorMarkdown,
    resolveDocAbs,
    exportProgress.start,
    exportProgress.finish,
    exportProgress.fail,
    refuseNonMarkdownExport,
  ]);

  const doExportLongPng = useCallback(async () => {
    const tab = tabsRef.current.find((t) => t.id === activeIdRef.current);
    if (refuseNonMarkdownExport(tab)) return;
    try {
      const md = currentEditorMarkdown();
      markdownRef.current = md;
      setStatus("正在导出长图…");
      const result = await exportMarkdownToLongPng({
        markdown: md,
        defaultName: tab?.title ?? "export",
        docAbs: resolveDocAbs(tab),
        onWorkStart: () => exportProgress.start("正在导出长图…"),
      });
      if (result === "cancelled") {
        exportProgress.fail();
        setStatus("已取消导出");
        return;
      }
      await exportProgress.finish();
      setStatus(result.format === "png" ? "已导出长图 PNG" : "已导出长图 JPG");
    } catch (e) {
      exportProgress.fail();
      setStatus(`导出长图失败: ${e}`);
    }
  }, [
    currentEditorMarkdown,
    resolveDocAbs,
    exportProgress.start,
    exportProgress.finish,
    exportProgress.fail,
    refuseNonMarkdownExport,
  ]);

  const doPdfToLongPng = useCallback(async () => {
    try {
      const result = await convertPickedPdfToLongPng({
        onWorkStart: () => {
          setStatus("正在将 PDF 转为长图…");
          exportProgress.start("正在将 PDF 转为长图…");
        },
      });
      if (result === "cancelled") {
        exportProgress.fail();
        setStatus("已取消");
        return;
      }
      await exportProgress.finish();
      setStatus(
        result.format === "png" ? "已将 PDF 转为长图 PNG" : "已将 PDF 转为长图 JPG",
      );
    } catch (e) {
      exportProgress.fail();
      setStatus(`PDF 转长图失败: ${e}`);
    }
  }, [exportProgress.start, exportProgress.finish, exportProgress.fail]);

  const doSaveAs = useCallback(async () => {
    flushActiveToTabs();
    const tab = tabsRef.current.find((t) => t.id === activeIdRef.current);
    if (!tab) return;
    const md = tab.content;
    try {
      const selected = await save({
        filters: [...TEXT_DIALOG_FILTERS],
        defaultPath: `${tab.title === "欢迎" ? "untitled" : tab.title}.md`,
      });
      await restoreUiAfterNativeDialog();
      if (!selected) return;
      const abs = await registerAndWriteAbs(selected, md);
      const upgraded: EditorTab = {
        ...tab,
        key: absKey(abs),
        title: abs.replace(/\\/g, "/").split("/").pop() || tab.title,
        content: md,
        savedContent: md,
        dirty: false,
        diskConflict: false,
        absPath: abs,
        relPath: undefined,
        docKind: docKindFromPath(abs),
      };
      const next = tabsRef.current.map((t) =>
        t.id === tab.id ? upgraded : t,
      );
      tabsRef.current = next;
      setTabs(next);
      removeDraft(tab.id);
      persistUntitledFromTabs(next);
      loadTabIntoEditor(upgraded);
      void refreshDiskBaseline(upgraded.id);
      setStatus(`已另存为 ${upgraded.title}`);
      await restoreUiAfterNativeDialog();
    } catch (e) {
      await restoreUiAfterNativeDialog();
      setStatus(`另存为失败: ${e}`);
    }
  }, [
    flushActiveToTabs,
    loadTabIntoEditor,
    refreshDiskBaseline,
    restoreUiAfterNativeDialog,
  ]);

  // 轮询活动 Tab 磁盘 mtime，检测外部修改
  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      if (cancelled || document.visibilityState === "hidden") return;
      const id = activeIdRef.current;
      if (!id) return;
      const tab = tabsRef.current.find((t) => t.id === id);
      if (!tab || (!tab.relPath && !tab.absPath)) return;
      if (tab.diskConflict) return;
      if (tab.diskMtimeMs == null) {
        void refreshDiskBaseline(tab.id);
        return;
      }
      try {
        const st = tab.relPath
          ? await fsStat(tab.relPath)
          : await fsStatAbs(tab.absPath!);
        if (cancelled) return;
        if (!st.exists) {
          const next = tabsRef.current.map((t) =>
            t.id === tab.id ? { ...t, diskConflict: true } : t,
          );
          tabsRef.current = next;
          setTabs(next);
          return;
        }
        if (st.mtimeMs !== tab.diskMtimeMs) {
          const next = tabsRef.current.map((t) =>
            t.id === tab.id ? { ...t, diskConflict: true } : t,
          );
          tabsRef.current = next;
          setTabs(next);
        }
      } catch {
        /* ignore */
      }
    };
    const onVis = () => {
      if (document.visibilityState === "visible") void tick();
    };
    const timer = window.setInterval(() => void tick(), 1500);
    document.addEventListener("visibilitychange", onVis);
    void tick();
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refreshDiskBaseline, activeId]);

  const reloadActiveFromDisk = useCallback(async () => {
    flushActiveToTabs();
    const tab = tabsRef.current.find((t) => t.id === activeIdRef.current);
    if (!tab) return;
    try {
      let content: string;
      if (tab.relPath) {
        content = await fsRead(tab.relPath);
      } else if (tab.absPath) {
        const res = await openAbsoluteFile(tab.absPath);
        content = res.content;
      } else {
        return;
      }
      const updated: EditorTab = {
        ...tab,
        content,
        savedContent: content,
        dirty: false,
        diskConflict: false,
      };
      const next = tabsRef.current.map((t) =>
        t.id === tab.id ? updated : t,
      );
      tabsRef.current = next;
      setTabs(next);
      loadTabIntoEditor(updated);
      void refreshDiskBaseline(tab.id);
      setStatus(`已从磁盘重新加载 ${tab.title}`);
    } catch (e) {
      setStatus(`重新加载失败: ${e}`);
    }
  }, [flushActiveToTabs, loadTabIntoEditor, refreshDiskBaseline]);

  const keepEditingDespiteDisk = useCallback(async () => {
    const tab = tabsRef.current.find((t) => t.id === activeIdRef.current);
    if (!tab || (!tab.relPath && !tab.absPath)) return;
    try {
      const st = tab.relPath
        ? await fsStat(tab.relPath)
        : await fsStatAbs(tab.absPath!);
      const next = tabsRef.current.map((t) =>
        t.id === tab.id
          ? {
              ...t,
              diskConflict: false,
              // 基线对齐到最新磁盘，之后保存将覆盖
              diskMtimeMs: st.exists ? st.mtimeMs : t.diskMtimeMs,
            }
          : t,
      );
      tabsRef.current = next;
      setTabs(next);
      setStatus(`已保留当前编辑；保存时将覆盖磁盘上的「${tab.title}」`);
    } catch {
      const next = tabsRef.current.map((t) =>
        t.id === tab.id ? { ...t, diskConflict: false } : t,
      );
      tabsRef.current = next;
      setTabs(next);
    }
  }, []);

  const jumpFindHit = useCallback(
    (index: number, len: number) => {
      if (sourceMode) {
        sourceRef.current?.selectRange?.(index, index + len);
        return;
      }
      editorRef.current?.selectTextNear?.(index, len);
    },
    [sourceMode],
  );

  const insertOrUpdateToc = useCallback(() => {
    const md = currentEditorMarkdown();
    const next = upsertToc(md);
    applyMarkdownReplace(next);
    setStatus("已插入/更新目录");
  }, [applyMarkdownReplace, currentEditorMarkdown]);

  const openRecentPath = useCallback(
    async (path: string, kind: string) => {
      try {
        if (kind === "folder") {
          const root = await openWorkspace(path);
          setWorkspaceRoot(root);
          setTreeKey((k) => k + 1);
          setStatus(`工作区: ${root}`);
          return;
        }
        const res = await openAbsoluteFile(path);
        if (res.mode === "workspace" && res.rel_path) {
          openOrFocusTab(createWorkspaceTab(res.rel_path, res.content));
        } else if (res.abs_path) {
          openOrFocusTab(createStandaloneTab(res.abs_path, res.content));
        }
      } catch (e) {
        setStatus(`打开失败: ${e}`);
      }
    },
    [openOrFocusTab],
  );

  const copyRenderedHtml = useCallback(async () => {
    try {
      const md = currentEditorMarkdown();
      const tab = tabsRef.current.find((t) => t.id === activeIdRef.current);
      const html = await markdownToHtmlString(md, resolveDocAbs(tab));
      await navigator.clipboard.writeText(html);
      setStatus("已复制渲染 HTML");
    } catch (e) {
      setStatus(`复制失败: ${e}`);
    }
  }, [currentEditorMarkdown, resolveDocAbs]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = themeIsDark(theme)
      ? "dark"
      : "light";
    const host = editorRef.current?.getHost();
    if (host) {
      void rewriteHtmlImgSrcs(host, resolveDocAbs(
        tabsRef.current.find((t) => t.id === activeIdRef.current),
      ));
    }
  }, [theme, resolveDocAbs]);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
      return;
    }
    void getCurrentWindow()
      .onDragDropEvent((event) => {
        if (event.payload.type !== "drop") return;
        const paths = event.payload.paths ?? [];
        if (paths.length === 0) return;
        void (async () => {
          for (const p of paths) {
            if (disposed) return;
            try {
              await handleDropPathRef.current(p);
            } catch (e) {
              setStatus(`拖放失败: ${e}`);
            }
          }
        })();
      })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch((e) => {
        setStatus(`拖放监听未就绪: ${e}`);
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void doSave();
      }
      if (mod && e.key.toLowerCase() === "o") {
        e.preventDefault();
        void openFolderDialog();
      }
      if (mod && e.key.toLowerCase() === "w") {
        e.preventDefault();
        if (activeIdRef.current) closeTab(activeIdRef.current);
      }
      if (mod && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFindReplaceMode(false);
        setFindOpen(true);
      }
      if (mod && e.key.toLowerCase() === "h") {
        e.preventDefault();
        setFindReplaceMode(true);
        setFindOpen(true);
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setWsSearchOpen(true);
      }
      if (mod && (e.key === "/" || e.code === "Slash" || e.key === "?")) {
        e.preventDefault();
        toggleSourceMode();
      }
      if (!sourceMode) {
        if (mod && e.key === "1") {
          e.preventDefault();
          runFormatAction(editorRef.current?.getCrepe() ?? null, "heading1");
        }
        if (mod && e.key === "2") {
          e.preventDefault();
          runFormatAction(editorRef.current?.getCrepe() ?? null, "heading2");
        }
        if (mod && e.key === "3") {
          e.preventDefault();
          runFormatAction(editorRef.current?.getCrepe() ?? null, "heading3");
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeTab, doSave, openFolderDialog, sourceMode, toggleSourceMode]);

  const onAction = useCallback(
    (action: MenuAction) => {
      if (String(action).startsWith("recent:")) {
        const path = String(action).slice("recent:".length);
        const entry = recent.find((r) => r.path === path);
        void openRecentPath(path, entry?.kind ?? "file");
        return;
      }
      switch (action) {
        case "openFolder":
          void openFolderDialog();
          break;
        case "openFile":
          void openFileDialog();
          break;
        case "save":
          void doSave();
          break;
        case "saveAs":
          void doSaveAs();
          break;
        case "exportPdf":
          void doExport("pdf");
          break;
        case "exportDoc":
          void doExport("docx");
          break;
        case "exportHtml":
          void doExport("html");
          break;
        case "exportImage":
          void doExportLongPng();
          break;
        case "pdfToLongPng":
          void doPdfToLongPng();
          break;
        case "copyHtml":
          void copyRenderedHtml();
          break;
        case "find":
          setFindReplaceMode(false);
          setFindOpen(true);
          break;
        case "findReplace":
          setFindReplaceMode(true);
          setFindOpen(true);
          break;
        case "workspaceSearch":
          setWsSearchOpen(true);
          break;
        case "insertToc":
          insertOrUpdateToc();
          break;
        case "insertFootnote": {
          const md = currentEditorMarkdown();
          const { ref, def } = nextFootnoteRef(md);
          const next = `${md}${md.endsWith("\n") ? "" : "\n"}${ref}\n\n${def}\n`;
          applyMarkdownReplace(next);
          setStatus(`已插入脚注 ${ref}（可在源码中编辑定义）`);
          break;
        }
        case "toggleFocus":
          setFocusMode((v) => {
            const next = !v;
            void settingsSet({ focusMode: next }).catch(() => {});
            return next;
          });
          break;
        case "toggleTypewriter":
          setTypewriterMode((v) => {
            const next = !v;
            void settingsSet({ typewriterMode: next }).catch(() => {});
            return next;
          });
          break;
        case "paperLayoutFluid":
          setPaperLayout("fluid");
          void settingsSet({ paperLayout: "fluid" }).catch(() => {});
          break;
        case "paperLayoutA4":
          setPaperLayout("a4");
          void settingsSet({ paperLayout: "a4" }).catch(() => {});
          break;
        case "paperStyleDocument":
          setPaperStyle("document");
          void settingsSet({ paperStyle: "document" }).catch(() => {});
          break;
        case "paperStyleHomework":
          setPaperStyle("homework");
          void settingsSet({ paperStyle: "homework" }).catch(() => {});
          break;
        case "paperStyleExam":
          setPaperStyle("exam");
          void settingsSet({ paperStyle: "exam" }).catch(() => {});
          break;
        case "toggleExamHeader":
          setExamHeaderEnabled((v) => {
            const next = !v;
            void settingsSet({ examHeaderEnabled: next }).catch(() => {});
            return next;
          });
          break;
        case "toggleExamSeal":
          setExamSealEnabled((v) => {
            const next = !v;
            void settingsSet({ examSealEnabled: next }).catch(() => {});
            return next;
          });
          break;
        case "newFile":
          void newFile();
          break;
        case "quit":
          void getCurrentWindow().close();
          break;
        case "toggleSource":
          toggleSourceMode();
          break;
        case "toggleSidebar":
          setShowSidebar((s) => !s);
          break;
        case "toggleOutline":
          setShowOutline((s) => !s);
          break;
        case "toggleAiPanel":
          setShowAiPanel((s) => !s);
          break;
        case "openSettings":
          setShowSettings(true);
          break;
        case "openLlmSettings":
          setShowLlmSettings(true);
          break;
        case "checkUpdate":
          setStatus("正在检查更新…");
          void (async () => {
            try {
              const ver = await getVersion().catch(() => "0.0.0");
              const result = await checkForUpdate(ver);
              if (result.updateAvailable) {
                setUpdateInfo(result);
                setStatus(`发现新版本 ${result.latestVersion}`);
              } else {
                setUpdateInfo(null);
                window.alert(
                  `当前已是最新版本（${result.currentVersion}）`,
                );
                setStatus("已是最新版本");
              }
            } catch (e) {
              const msg = e instanceof Error ? e.message : String(e);
              window.alert(`检查更新失败：${msg}`);
              setStatus("检查更新失败");
            }
          })();
          break;
        case "feedback":
          setShowFeedback(true);
          break;
        case "tipAuthor":
          setShowTipAuthor(true);
          break;
        case "privacy":
          setShowPrivacy(true);
          break;
        case "about":
          void getVersion()
            .catch(() => "0.0.0")
            .then((ver) => {
              window.alert(
                `墨见 Mojian ${ver}\n真所见即所得 Markdown 编辑器\n支持 Windows / macOS / Linux（不兼容 Win7）\nCtrl/⌘+/ 源码 · Ctrl/⌘+W 关闭标签`,
              );
            });
          break;
        default: {
          const themeId = themeIdFromAction(action);
          if (themeId) {
            applyTheme(themeId);
            break;
          }
          if (isTextColorMenuAction(action)) {
            const id = textColorIdFromAction(action);
            const sel = getEditorSelection();
            if (!sel) {
              setStatus("请先选中要着色的文本");
              break;
            }
            const next = applyTextColorId(sel, id);
            const ok = sourceMode
              ? sourceRef.current?.replaceSelection(next)
              : editorRef.current?.replaceSelection(next);
            if (ok) {
              markDirtyFrom(currentEditorMarkdown());
              setStatus(
                id === "default" ? "已恢复默认色" : `已设置文字颜色`,
              );
            } else {
              setStatus("着色失败：无法写回选区");
            }
            break;
          }
          if (!sourceMode) {
            runFormatAction(editorRef.current?.getCrepe() ?? null, action);
          }
          break;
        }
      }
    },
    [
      applyTheme,
      applyMarkdownReplace,
      copyRenderedHtml,
      currentEditorMarkdown,
      doExport,
      doExportLongPng,
      doPdfToLongPng,
      doSave,
      doSaveAs,
      getEditorSelection,
      insertOrUpdateToc,
      markDirtyFrom,
      newFile,
      openFileDialog,
      openFolderDialog,
      openRecentPath,
      recent,
      sourceMode,
      toggleSourceMode,
    ],
  );

  return (
    <div className="app-shell">
      <MenuBar
        onAction={onAction}
        dirty={dirty}
        title={title}
        sourceMode={sourceMode}
        recent={recent}
        paperLayout={paperLayout}
        paperStyle={paperStyle}
        examHeaderEnabled={examHeaderEnabled}
        examSealEnabled={examSealEnabled}
      />
      <TabBar
        tabs={tabs}
        activeId={activeId}
        onSelect={focusTab}
        onClose={closeTab}
        pathTitle={(tab) =>
          resolveDocAbs(tab) ?? tab.relPath ?? tab.title
        }
      />
      <div className="main-row">
        {showSidebar ? (
          <aside className="sidebar left">
            <FileTree
              workspaceRoot={workspaceRoot}
              activeRel={activeRel}
              onOpenFile={(rel) => void openWorkspaceFile(rel)}
              refreshKey={treeKey}
            />
          </aside>
        ) : null}
        <main className="editor-pane">
          {activeTab?.diskConflict && (activeTab.relPath || activeTab.absPath) ? (
            <div className="disk-conflict-banner" role="status">
              <span className="disk-conflict-msg">
                「{activeTab.title}」已在外部被修改
              </span>
              <div className="disk-conflict-actions">
                <button
                  type="button"
                  className="disk-conflict-btn primary"
                  onClick={() => void reloadActiveFromDisk()}
                >
                  重新加载
                </button>
                <button
                  type="button"
                  className="disk-conflict-btn"
                  onClick={() => void keepEditingDespiteDisk()}
                >
                  保留当前编辑
                </button>
              </div>
            </div>
          ) : null}
          {frontMatter ? (
            <div className="front-matter-bar" title={frontMatter.raw}>
              <span className="fm-label">YAML</span>
              {frontMatter.title ? (
                <span className="fm-title">{frontMatter.title}</span>
              ) : (
                <span className="fm-title muted">front matter</span>
              )}
              {frontMatter.tags ? (
                <span className="fm-tags">{frontMatter.tags}</span>
              ) : null}
            </div>
          ) : null}
          {activeEditorMod.live === "crepe" ? (
            <div
              className={
                (sourceMode ? "editor-layer is-hidden" : "editor-layer") +
                (paperLayout === "a4" ? " is-paper-a4" : "")
              }
            >
              <div
                className={
                  "paper-sheet" +
                  ` is-style-${paperStyle}` +
                  (paperLayout === "a4" ? " is-paper-a4" : "") +
                  (paperLayout === "a4" &&
                  paperStyle === "exam" &&
                  examSealEnabled
                    ? " has-exam-seal"
                    : "")
                }
                style={
                  paperLayout === "a4"
                    ? ({
                        ["--paper-mt"]: `${paperMarginTop}mm`,
                        ["--paper-mr"]: `${paperMarginRight}mm`,
                        ["--paper-mb"]: `${paperMarginBottom}mm`,
                        ["--paper-ml"]: `${paperMarginLeft}mm`,
                      } as CSSProperties)
                    : undefined
                }
              >
                {paperLayout === "a4" && paperStyle === "exam" ? (
                  <ExamPaperChrome
                    school={examSchool}
                    title={examTitle}
                    headerEnabled={examHeaderEnabled}
                    sealEnabled={examSealEnabled}
                    onSchoolChange={(v) => {
                      setExamSchool(v);
                      void settingsSet({ examSchool: v }).catch(() => {});
                    }}
                    onTitleChange={(v) => {
                      setExamTitle(v);
                      void settingsSet({ examTitle: v }).catch(() => {});
                    }}
                  />
                ) : null}
                <CrepeEditor
                  key={htmlEnabled ? "html-on" : "html-off"}
                  ref={editorRef}
                  initialMarkdown={markdownRef.current}
                  onChange={markDirtyFrom}
                  onLinkClick={onEditorLinkClick}
                  onContextMenu={onEditorContextMenu}
                  onAssetError={(msg) => setStatus(`图片失败: ${msg}`)}
                  htmlEnabled={htmlEnabled}
                  docAbsPath={activeDocAbs}
                  focusMode={focusMode}
                  typewriterMode={typewriterMode}
                  className="crepe-host"
                />
              </div>
            </div>
          ) : null}
          {activeEditorMod.live === "structured" &&
          activeEditorMod.structuredKind ? (
            <div
              className={
                sourceMode ? "editor-layer is-hidden" : "editor-layer"
              }
            >
              <StructuredDocEditor
                kind={activeEditorMod.structuredKind}
                value={markdown}
                onChange={markDirtyFrom}
                active={!sourceMode}
              />
            </div>
          ) : null}
          <SourceEditor
            ref={sourceRef}
            value={markdown}
            onChange={markDirtyFrom}
            theme={theme}
            extensions={activeEditorMod.sourceExtensions()}
            extensionsKey={`${activeEditorMod.id}:${activeEditorMod.sourceLanguage}`}
            active={
              sourceMode || activeEditorMod.live === "source"
            }
            onContextMenu={onEditorContextMenu}
          />
        </main>
        {(showOutline && activeEditorMod.live === "crepe") || showAiPanel ? (
          <aside className="sidebar right sidebar-right-stack">
            {showOutline && activeEditorMod.live === "crepe" ? (
              <div className="outline-pane">
                <div className="panel-title">大纲</div>
                <Outline markdown={markdown} onJump={jumpOutline} />
              </div>
            ) : null}
            {showAiPanel ? (
              <AiPanel
                ref={aiPanelRef}
                hasKey={hasAiKey}
                keyInvalid={aiKeyInvalid}
                busy={aiBusy}
                mode={aiMode}
                note={aiNote}
                supportsMultimodal={supportsMultimodal}
                images={aiImages}
                onModeChange={setAiMode}
                onNoteChange={setAiNote}
                onImagesChange={setAiImages}
                onRun={(id, note) => void runAi(id, note)}
                onOpenSettings={() => setShowLlmSettings(true)}
                statusText={aiPanelStatus}
              />
            ) : null}
          </aside>
        ) : null}
      </div>
      <footer className="status-bar">
        <span>{status}</span>
        <span className="status-mode">
          {activeEditorMod.live === "source"
            ? `纯文本 · ${activeEditorMod.sourceLanguage}`
            : activeEditorMod.live === "structured"
              ? sourceMode
                ? `源码 · ${activeEditorMod.structuredKind?.toUpperCase()}`
                : `Live · ${activeEditorMod.structuredKind?.toUpperCase()}`
              : sourceMode
                ? "源代码"
                : "Live"}
          {tabs.length > 1 ? ` · ${tabs.length} 标签` : ""}
          {focusMode ? " · 专注" : ""}
          {typewriterMode ? " · 打字机" : ""}
          {paperLayout === "a4" ? " · A4" : ""}
          {paperStyle === "homework"
            ? " · 作业纸"
            : paperStyle === "exam"
              ? " · 试卷"
              : ""}
          {` · ${wordStats.words} 词 · ${wordStats.chars} 字 · ~${wordStats.readingMin} 分钟`}
        </span>
      </footer>
      <FindReplace
        open={findOpen}
        replaceMode={findReplaceMode}
        onClose={() => setFindOpen(false)}
        getText={() => currentEditorMarkdown()}
        onJump={jumpFindHit}
        onReplaceAll={applyMarkdownReplace}
        onReplaceOne={(from, to, text) => {
          const md = currentEditorMarkdown();
          applyMarkdownReplace(md.slice(0, from) + text + md.slice(to));
        }}
      />
      <WorkspaceSearchModal
        open={wsSearchOpen}
        onClose={() => setWsSearchOpen(false)}
        onOpen={(rel, line) => {
          void openWorkspaceFile(rel).then(() => {
            window.setTimeout(() => {
              sourceRef.current?.scrollToLine(line);
            }, 80);
          });
        }}
      />
      <ExportProgress
        visible={exportProgress.visible}
        percent={exportProgress.percent}
        label={exportProgress.label}
      />
      <SettingsModal
        open={showSettings}
        onClose={() => setShowSettings(false)}
        onChanged={applySettingsView}
        onPaperMarginsChange={(m) => {
          setPaperMarginTop(m.top);
          setPaperMarginRight(m.right);
          setPaperMarginBottom(m.bottom);
          setPaperMarginLeft(m.left);
        }}
      />
      <LlmSettingsModal
        open={showLlmSettings}
        onClose={() => setShowLlmSettings(false)}
        onChanged={applySettingsView}
      />
      <UpdateAvailableModal
        info={updateInfo}
        onClose={() => setUpdateInfo(null)}
      />
      <FeedbackModal
        open={showFeedback}
        onClose={() => setShowFeedback(false)}
      />
      <TipAuthorModal
        open={showTipAuthor}
        onClose={() => setShowTipAuthor(false)}
      />
      <PrivacyModal
        open={showPrivacy}
        onClose={() => setShowPrivacy(false)}
      />
      <AiDiffModal
        preview={aiDiff}
        onAccept={() => {
          if (!aiDiff) return;
          const ok = applyAiResult(
            aiDiff.after,
            aiDiff.replaceSelection,
            aiDiff.before,
            {
              from: aiDiff.from,
              to: aiDiff.to,
              inTableCell: aiDiff.inTableCell,
              tableSelectionBlocked: aiDiff.tableSelectionBlocked,
              writeMode: aiDiff.writeMode,
            },
          );
          if (!ok) {
            const msg = aiDiff.tableSelectionBlocked
              ? "表内选区写回失败，请只选中同一单元格内的文字"
              : "启用失败：原文已变化或找不到选区，请手动复制「处理后」内容";
            setStatus(msg);
            setAiPanelStatus(msg);
            return;
          }
          const msg = `已启用：${aiDiff.label}`;
          setStatus(msg);
          setAiPanelStatus(msg);
          setAiDiff(null);
        }}
        onDiscard={() => {
          if (aiDiff) {
            const msg = `已丢弃：${aiDiff.label}`;
            setStatus(msg);
            setAiPanelStatus(msg);
          }
          setAiDiff(null);
        }}
      />
      <input
        ref={insertCtxImageInputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(e) => void onCtxImagePicked(e.target.files)}
      />
      <AiContextMenu
        open={ctxMenu.open}
        x={ctxMenu.x}
        y={ctxMenu.y}
        hasKey={hasAiKey && !aiKeyInvalid}
        hasSelection={ctxMenu.hasSelection}
        linkHref={ctxMenu.linkHref}
        showInsert={!sourceMode}
        onInsert={onEditorInsert}
        onRun={(id) => void runAi(id, "")}
        onOpenAiPanel={() => {
          setShowAiPanel(true);
          setAiMode(ctxMenu.hasSelection ? "write" : "subject");
          window.setTimeout(() => {
            if (!ctxMenu.hasSelection) aiPanelRef.current?.focusNote();
          }, 50);
        }}
        onEdit={(action) => {
          if (!sourceMode) {
            editorRef.current?.focus();
            runFormatAction(editorRef.current?.getCrepe() ?? null, action);
            return;
          }
          sourceRef.current?.focus();
          const cmd =
            action === "cut"
              ? "cut"
              : action === "copy"
                ? "copy"
                : action === "paste"
                  ? "paste"
                  : "selectAll";
          try {
            document.execCommand(cmd);
          } catch {
            /* ignore */
          }
        }}
        onOpenLink={(href) => onEditorLinkClick(href)}
        onOpenSettings={() => setShowLlmSettings(true)}
        onClose={() => setCtxMenu((m) => ({ ...m, open: false }))}
      />
    </div>
  );
}
