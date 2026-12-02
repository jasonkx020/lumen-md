type Props = {
  open: boolean;
  onClose: () => void;
};

export function TipAuthorModal({ open, onClose }: Props) {
  if (!open) return null;

  return (
    <div
      className="settings-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tip-dialog-title"
      onClick={onClose}
    >
      <div
        className="settings-dialog-panel tip-dialog-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="settings-header">
          <h2 id="tip-dialog-title">打赏作者</h2>
          <button
            type="button"
            className="settings-close"
            aria-label="关闭"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <p className="settings-hint tip-dialog-hint">
          自愿支持，请喝杯咖啡。与功能无关。
        </p>
        <div className="tip-dialog-qr-wrap">
          <img
            className="tip-dialog-qr"
            src="/tip_code.jpg"
            alt="打赏二维码"
            width={240}
            height={240}
          />
        </div>
        <div className="settings-actions">
          <button type="button" className="primary" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
