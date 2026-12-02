# 发版规范

本文约束墨见（Mojian）的版本发布方式。  
**基准线**：[`docs/releases/0.1.0.md`](releases/0.1.0.md)（首次公开发布）。后续版本必须相对该基准线（及上一正式版）说明差异。

## 1. 版本号

- 唯一手改源：[`apps/live/package.json`](../apps/live/package.json) 的 `version`
- 格式：`MAJOR.MINOR.PATCH`（SemVer）
- `tauri dev` / `tauri build` 经 `npm run sync-version` 同步到 `tauri.conf.json` 与 `Cargo.toml`
- **禁止**在关于对话框、README、安装包文案中手写第二套版本号；UI 用 `getVersion()`

含义约定：

| 变更类型 | 版本 | 示例 |
|----------|------|------|
| 不兼容变更（设置/存储路径/文件格式破坏、平台承诺收缩） | MAJOR | 0.x → 1.0；1.0 → 2.0 |
| 新能力、明显体验改进（向后兼容） | MINOR | 0.1.0 → 0.2.0 |
| 缺陷修复、文案/图标/依赖小更新、无行为契约变化 | PATCH | 0.1.0 → 0.1.1 |

当前仍处 `0.y.z`：允许较大功能迭代走 MINOR；一旦进入 `1.0.0`，破坏性变更必须升 MAJOR。

## 2. 每次发版必交物

发版前须齐备以下文件；缺一不可对外宣称「正式版」：

1. **抬版本**：只改 `apps/live/package.json` → 跑通 `npm run sync-version`，确认三处版本一致  
2. **发布说明**：新增 `docs/releases/x.y.z.md`（见下文模板）  
3. **更新日志**：在 [`CHANGELOG.md`](../CHANGELOG.md) **顶部**追加同版本条目（摘要即可，细节链到发布说明）  
4. **构建产物**：`pack-live.bat` 或 `npm run tauri build` 产出安装包；Windows 至少保留 NSIS 或 MSI 之一  
5. **commerce-hub 发版（必做）**：在 sibling 仓 `commerce-hub` 为产品码 **`lumen`** 上传安装包并标记 latest；应用内「检查更新」读取  
   `https://ycwl.lvhuazixun.cn/api/v1/products/lumen/latest.json`，下载页回退  
   `https://ycwl.lvhuazixun.cn/lumen/download`（仅提示并打开浏览器，**不自动安装**）  
6. **GitHub Release（可选并存）**：可在 `jasonkx020/lumen-md` 同步打 tag / 上传包，但**应用内检查以 hub 为准**  
7. **自检**：按发布说明中的「验收清单」逐项勾选（可复制到 PR / Issue）；含帮助菜单「检查更新 / 意见反馈」联通性

可选但推荐：代码签名、杀软白名单提报（见 `apps/live/README.md`）。

意见反馈：`POST https://ycwl.lvhuazixun.cn/api/v1/feedback`，字段 `product=lumen`（与密笺 `memo`、输入法 `ime` 同接口）。

## 3. 发布说明模板（相对基准对比）

每个 `docs/releases/x.y.z.md` 必须包含下列章节（标题保持一致，便于 diff）：

```markdown
# 墨见 x.y.z 发布说明

- 发布日期：YYYY-MM-DD
- 相对基准：0.1.0
- 相对上一版：a.b.c（首发则写「无，本版为基准」）

## 一句话

（面向用户的一句定位）

## 相对上一版的变更

### 新增
### 改进
### 修复
### 破坏性变更 / 迁移说明
（若无，写「无」）

## 相对 0.1.0 基准线的能力对照

用表格列出与 [`0.1.0.md`](releases/0.1.0.md)「能力基线」各节的差异状态：
`保持` / `增强` / `收缩` / `移除`。收缩或移除必须写清原因与替代方案。

## 平台与安装

（支持的 OS、安装包形态、是否签名）

## 已知限制

（相对基准新增/关闭的限制都要写）

## 验收清单

- [ ] 版本三处一致（package / tauri.conf / Cargo）
- [ ] 关于对话框版本正确
- [ ] 打开/保存/另存为
- [ ] 导出 PDF / DOCX / HTML 至少各一次
- [ ] （本版新增项…）
```

## 4. 禁止事项

- 不改版本号就对外发安装包，或同版本覆盖发布（热修须升 PATCH）
- 跳过 `docs/releases/` 与 `CHANGELOG.md` 只发二进制
- 在发版说明中只写「若干修复」而不列可核对条目
- 悄悄缩小平台承诺（如去掉某 OS）却不标破坏性变更
- 重新引入 Classic / Win7 绿包轨道（工程约定：仅 Live）
- 变更 `identifier` / `ProjectDirs` / keyring SERVICE / 草稿 localStorage key 却不写迁移说明

## 5. 文档索引

| 文档 | 用途 |
|------|------|
| [`docs/releases/0.1.0.md`](releases/0.1.0.md) | 首次发布介绍与能力基准线 |
| [`docs/releases/x.y.z.md`](releases/) | 各版本相对基准的发布说明 |
| [`CHANGELOG.md`](../CHANGELOG.md) | 面向浏览的短摘要时间线 |
| [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) | 架构（非发版清单） |
