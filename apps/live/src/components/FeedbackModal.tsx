import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { submitFeedback, type FeedbackKind } from "../api";

type Props = {
  open: boolean;
  onClose: () => void;
};

const KINDS: { id: FeedbackKind; label: string }[] = [
  { id: "bug", label: "Bug" },
  { id: "idea", label: "意见建议" },
  { id: "other", label: "其他" },
];

export function FeedbackModal({ open, onClose }: Props) {
  const [kind, setKind] = useState<FeedbackKind>("other");
  const [contact, setContact] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!open) return;
    setMsg("");
    setBusy(false);
  }, [open]);

  if (!open) return null;

  const onSubmit = () => {
    if (busy) return;
    setBusy(true);
    setMsg("正在提交…");
    void (async () => {
      try {
        const appVersion = await getVersion().catch(() => "0.0.0");
        await submitFeedback({
          kind,
          body,
          contact: contact.trim() || undefined,
          appVersion,
        });
        setMsg("已提交，感谢反馈。");
        setBody("");
        setContact("");
        setKind("other");
      } catch (e) {
        setMsg(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    })();
  };

  return (
    <div
      className="settings-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-dialog-title"
      onClick={onClose}
    >
      <div
        className="settings-dialog-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="settings-header">
          <h2 id="feedback-dialog-title">意见反馈</h2>
          <button
            type="button"
            className="settings-close"
            aria-label="关闭"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="settings-field">
          <span>类型</span>
          <div className="settings-margin-presets">
            {KINDS.map((k) => (
              <button
                key={k.id}
                type="button"
                className={
                  kind === k.id
                    ? "settings-preset-btn is-active"
                    : "settings-preset-btn"
                }
                disabled={busy}
                onClick={() => setKind(k.id)}
              >
                {k.label}
              </button>
            ))}
          </div>
        </div>

        <label className="settings-field">
          联系方式（可选）
          <input
            type="text"
            value={contact}
            disabled={busy}
            placeholder="邮箱 / 微信"
            maxLength={200}
            onChange={(e) => setContact(e.target.value)}
          />
        </label>

        <label className="settings-field">
          正文
          <textarea
            className="settings-css"
            value={body}
            disabled={busy}
            rows={8}
            placeholder="请描述问题或建议"
            maxLength={4000}
            onChange={(e) => setBody(e.target.value)}
          />
        </label>

        {msg ? <p className="settings-msg">{msg}</p> : null}

        <div className="settings-actions">
          <button type="button" disabled={busy} onClick={onClose}>
            关闭
          </button>
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={onSubmit}
          >
            提交
          </button>
        </div>
      </div>
    </div>
  );
}
