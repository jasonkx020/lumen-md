# 墨见（Mojian）架构

主产品为 Live：`apps/live`（Tauri 2 + Milkdown Crepe）。不维护 Classic / Win7 绿包。

## 数据流

1. 打开：`open_workspace` / `open_absolute_file` → 沙箱内 `fs_read` → 前端 `setMarkdown`
2. 编辑：Crepe 文档为真理；`markdownUpdated` 驱动脏标记与大纲
3. 保存：`getMarkdown()` → `fs_write`（tmp + flush + rename 原子写）
4. 拖放：`onDragDropEvent` → 打开文件夹或 md

安全：路径沙箱拒绝 `..` / 绝对逃逸；CSP `default-src 'self'`；文件软上限 8 MiB。

## 目录

- `apps/live`：前端（Vite + React + Crepe）
- `apps/live/src-tauri`：Rust 后端（沙箱 FS、设置、导出、LLM IPC）；独立 Cargo workspace

## 平台

- Windows 10/11 + WebView2（**不兼容 Win7**）
- macOS / Linux（见根 README 依赖说明）
