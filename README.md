# 墨见（Mojian）

本地所见即所得 Markdown 编辑器（Tauri 2 + Milkdown Crepe）。

**平台**：Windows 10/11（WebView2）、macOS、Linux。**不兼容 Windows 7。**

## 开发

```bash
cd apps/live
npm install
npm run tauri dev
```

Windows：

```bat
cd apps\live
npm install
npm run tauri dev
```

或根目录：`pack-live.bat`（发布构建）。

## 发布构建

```bash
cd apps/live
npm run tauri build
```

产物：`apps/live/src-tauri/target/release/` 与 `bundle/`。

| 平台 | 常见产物 |
|------|----------|
| Windows | NSIS / MSI（需 WebView2 Runtime） |
| macOS | `.app` / `.dmg` |
| Linux | `.deb` / `.rpm` / AppImage（需 WebKitGTK） |

Rust 工具链见 `apps/live/src-tauri/rust-toolchain.toml`（`stable`）。

### 版本号

只改一处：[`apps/live/package.json`](apps/live/package.json) 的 `version`。`tauri dev` / `tauri build` 会自动同步到 `tauri.conf.json` 与 `Cargo.toml`。

### 依赖提示

- **Windows**：WebView2；PDF 导出可用 Edge/Chrome，或 LibreOffice / Word
- **macOS**：Xcode CLT；PDF 导出可用 Chrome / Edge / Chromium，或 LibreOffice
- **Linux**：`webkit2gtk` 等 Tauri 系统依赖；PDF 导出可用 Chromium/Chrome/Edge，或 LibreOffice；API Key 走 Secret Service（如 gnome-keyring）

### 快捷键

- `Ctrl/⌘+O` 打开文件夹 · `Ctrl/⌘+S` 保存 · `Ctrl/⌘+/` 源代码模式
- `Ctrl/⌘+B` / `Ctrl/⌘+I` 加粗/斜体（编辑器内）

## 版本与发版

- 当前版本：**0.1.0**（首次公开发布）
- 发布介绍与能力基准线：[docs/releases/0.1.0.md](docs/releases/0.1.0.md)
- 后续发版约束：[docs/RELEASE.md](docs/RELEASE.md)
- 更新摘要：[CHANGELOG.md](CHANGELOG.md)

## 架构

见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。
