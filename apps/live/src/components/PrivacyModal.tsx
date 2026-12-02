import { PRIVACY_BODY, PRIVACY_TITLE } from "../content/privacy";

type Props = {
  open: boolean;
  onClose: () => void;
};

export function PrivacyModal({ open, onClose }: Props) {
  if (!open) return null;

  return (
    <div
      className="settings-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-dialog-title"
      onClick={onClose}
    >
      <div
        className="settings-dialog-panel privacy-dialog-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="settings-header">
          <h2 id="privacy-dialog-title">{PRIVACY_TITLE}</h2>
          <button
            type="button"
            className="settings-close"
            aria-label="关闭"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <pre className="privacy-dialog-body">{PRIVACY_BODY}</pre>
        <div className="settings-actions">
          <button type="button" className="primary" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
