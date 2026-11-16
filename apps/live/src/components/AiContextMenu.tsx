import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  getQuickCapabilities,
  type AiCapabilityId,
} from "../ai/capabilities";
import { platformShortcut } from "../platform";

export type EditMenuAction = "cut" | "copy" | "paste" | "selectAll";

export type InsertMenuAction =
  | "formulaInline"
  | "formulaBlock"
  | "mermaid"
  | "table"
  | "codeBlock"
  | "image"
  | "hr";

type Props = {
  x: number;
  y: number;
  open: boolean;
  hasKey: boolean;
  hasSelection: boolean;
  /** 右键落在链接上时的 href（本地路径或外链） */
  linkHref?: string | null;
  /** 所见即所得时显示插入分组 */
  showInsert?: boolean;
  onInsert?: (id: InsertMenuAction) => void;
  /** 即时能力：空 note 一键跑 */
  onRun: (id: AiCapabilityId) => void;
  /** 打开完整 AI 面板（可写补充说明） */
  onOpenAiPanel: () => void;
  onEdit: (action: EditMenuAction) => void;
  onOpenLink?: (href: string) => void;
  onOpenSettings: () => void;
  onClose: () => void;
};

const PAD = 8;
const EST_W = 220;
const EST_H = 480;

const INSERT_ITEMS: { id: InsertMenuAction; label: string }[] = [
  { id: "formulaInline", label: "行内公式 $…$" },
  { id: "formulaBlock", label: "块级公式" },
  { id: "mermaid", label: "Mermaid 图" },
  { id: "table", label: "表格" },
  { id: "codeBlock", label: "代码块" },
  { id: "image", label: "图片" },
  { id: "hr", label: "分隔线" },
];

function clampPos(
  x: number,
  y: number,
  w: number,
  h: number,
): { left: number; top: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let left = x;
  let top = y;
  if (left + w > vw - PAD) left = Math.max(PAD, vw - w - PAD);
  if (top + h > vh - PAD) top = Math.max(PAD, vh - h - PAD);
  if (left < PAD) left = PAD;
  if (top < PAD) top = PAD;
  return { left, top };
}

export function AiContextMenu({
  x,
  y,
  open,
  hasKey,
  hasSelection,
  linkHref = null,
  showInsert = false,
  onInsert,
  onRun,
  onOpenAiPanel,
  onEdit,
  onOpenLink,
  onOpenSettings,
  onClose,
}: Props) {
  const [pos, setPos] = useState(() => clampPos(x, y, EST_W, EST_H));
  const rootRef = useRef<HTMLDivElement>(null);
  const quick = getQuickCapabilities();
  const hasLink = !!(linkHref && linkHref.trim() && linkHref !== "#");

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      const t = e.target as Node | null;
      if (rootRef.current?.contains(t)) return;
      onClose();
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("scroll", onClose, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("scroll", onClose, true);
      window.removeEventListener("resize", onClose);
    };
  }, [open, onClose]);

  useLayoutEffect(() => {
    if (!open) return;
    const next = rootRef.current
      ? clampPos(
          x,
          y,
          rootRef.current.getBoundingClientRect().width,
          rootRef.current.getBoundingClientRect().height,
        )
      : clampPos(x, y, EST_W, EST_H);
    setPos(next);
  }, [open, x, y, hasKey, showInsert, hasLink]);

  if (!open) return null;

  const edit = (action: EditMenuAction) => {
    onEdit(action);
    onClose();
  };

  const insert = (id: InsertMenuAction) => {
    onInsert?.(id);
    onClose();
  };

  return createPortal(
    <div
      ref={rootRef}
      className="ai-context-menu"
      style={{ left: pos.left, top: pos.top }}
      role="menu"
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {hasLink && onOpenLink ? (
        <>
          <button
            type="button"
            className="ai-context-item"
            title={linkHref ?? undefined}
            onClick={() => {
              onOpenLink(linkHref!.trim());
              onClose();
            }}
          >
            打开链接
            <span className="ai-context-shortcut">
              {platformShortcut("Ctrl+Click")}
            </span>
          </button>
          <div className="ai-context-sep" />
        </>
      ) : null}
      <button
        type="button"
        className="ai-context-item"
        disabled={!hasSelection}
        onClick={() => edit("cut")}
      >
        剪切
        <span className="ai-context-shortcut">
          {platformShortcut("Ctrl+X")}
        </span>
      </button>
      <button
        type="button"
        className="ai-context-item"
        disabled={!hasSelection}
        onClick={() => edit("copy")}
      >
        复制
        <span className="ai-context-shortcut">
          {platformShortcut("Ctrl+C")}
        </span>
      </button>
      <button
        type="button"
        className="ai-context-item"
        onClick={() => edit("paste")}
      >
        粘贴
        <span className="ai-context-shortcut">
          {platformShortcut("Ctrl+V")}
        </span>
      </button>
      <button
        type="button"
        className="ai-context-item"
        onClick={() => edit("selectAll")}
      >
        全选
        <span className="ai-context-shortcut">
          {platformShortcut("Ctrl+A")}
        </span>
      </button>

      {showInsert && onInsert ? (
        <>
          <div className="ai-context-sep" />
          <div className="ai-context-section-label">插入</div>
          {INSERT_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="ai-context-item"
              onClick={() => insert(item.id)}
            >
              {item.label}
            </button>
          ))}
        </>
      ) : null}

      <div className="ai-context-sep" />

      {!hasKey ? (
        <button
          type="button"
          className="ai-context-item"
          onClick={() => {
            onOpenSettings();
            onClose();
          }}
        >
          配置大模型…
        </button>
      ) : hasSelection ? (
        <>
          <div className="ai-context-section-label">AI 写作</div>
          {quick.map((c) => (
            <button
              key={c.id}
              type="button"
              className="ai-context-item"
              title={c.description}
              onClick={() => {
                onRun(c.id);
                onClose();
              }}
            >
              {c.label}
            </button>
          ))}
          <div className="ai-context-sep" />
          <button
            type="button"
            className="ai-context-item"
            onClick={() => {
              onOpenAiPanel();
              onClose();
            }}
          >
            在助手中打开…
          </button>
        </>
      ) : (
        <>
          <div className="ai-context-section-label">AI</div>
          <button
            type="button"
            className="ai-context-item"
            onClick={() => {
              onOpenAiPanel();
              onClose();
            }}
          >
            打开助手（学科生成）…
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}
