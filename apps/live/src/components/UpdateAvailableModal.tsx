import { openUrl } from "@tauri-apps/plugin-opener";
import type { UpdateCheckResult } from "../api";

type Props = {
  info: UpdateCheckResult | null;
  onClose: () => void;
};

export function UpdateAvailableModal({ info, onClose }: Props) {
  if (!info) return null;

  const openDownload = () => {
    void openUrl(info.downloadUrl).catch(() => {
      window.alert("无法打开浏览器，请手动访问：\n" + info.downloadUrl);
    });
  };

  return (
    <div
      className="settings-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-dialog-title"
      onClick={onClose}
    >
      <div
        className="settings-dialog-panel update-dialog-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="settings-header">
          <h2 id="update-dialog-title">发现新版本</h2>
          <button
            type="button"
            className="settings-close"
            aria-label="关闭"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <p className="update-dialog-body">
          当前版本 <strong>{info.currentVersion}</strong>
          <br />
          可更新至 <strong>{info.latestVersion}</strong>
          {info.releaseName ? (
            <>
              <br />
              <span className="settings-hint">{info.releaseName}</span>
            </>
          ) : null}
        </p>
        <div className="settings-actions">
          <button type="button" onClick={onClose}>
            稍后
          </button>
          <button type="button" className="primary" onClick={openDownload}>
            打开下载页面
          </button>
        </div>
      </div>
    </div>
  );
}
