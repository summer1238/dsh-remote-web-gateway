# 兼容性清单（V2）

> 状态含义：
> - `实现支持` = 源码/结构就绪，映射与下载验证通用（不代表真实验证）；
> - `已验证` = 有真实设备/真实公网/真人证据；
> - `未验证` = 尚无真实平台证据（不宣传为支持）。

## 固定源码基线

- DSH 固定源码（本机验收基线）：`99f6f02fecdb7dff40c3fbc9470f5907c29f74ca`（tag `dsh-v0.1.0-rc.7`）
- DSH Remote Web Gateway V2：`0.2.0-rc.1`（发布候选，尚未发布 npm；首个公开 RC 计划 `0.2.0-rc.2`）
- 插件兼容声明（peer）：DSH `0.1.0-rc.5+` 客户端包 / cordis `^4.0.1`

## Host（运行插件 + 隧道的电脑）

| 平台 | 实现支持 | 已验证 | 说明 |
|---|---|---|---|
| Windows x64 | ✅ | ✅ | 真实公网 Quick Tunnel 冒烟 + 真实 DSH 插件加载 + 真实 E2E（配对→会话→代理→WS→撤销）；主要真实验证平台 |
| Windows ia32 | ✅ | ❌ | resolver prepared：官方 asset 映射存在，无实机证据 |
| macOS x64 / arm64 | ⚠️ | ❌ | resolver prepared：官方 asset 为 `.tgz`，当前无可靠解压流程，**fail closed**（`unsupported-platform`） |
| Linux x64 / ia32 / arm / arm64 | ✅ | ❌ | resolver prepared：官方 asset 映射存在，无实机证据 |

- **不宣传「Windows / macOS / Linux 全平台完整支持」**。仅 Windows x64 经过端到端验证。
- 远程端（手机/平板）**只需要浏览器**，不下载、不运行 cloudflared。

## Remote browser（远程访问端）

| 平台 | 实现支持 | 已验证 | 说明 |
|---|---|---|---|
| Android（Phone） | ✅ | ✅ | **已真实验证**：V1 时代真实设备完成基础远程能力（认证→DSH UI）；V2 Phone UI 真机视觉验收 PASS（R06C4C/C1）；完整操作矩阵（横屏/键盘/上传下载）仍待补录 |
| iPhone | ✅ | ❌ | 检测与 Phone UI 实现存在；**没有真实 iPhone 验收就不能写真实验证**（pending 人工） |
| iPad / 平板 | ✅ | ❌ | 使用 **DSH 原生界面**（不声称「平板专属适配 UI」）；无物理设备验收（pending） |
| Desktop（≥1024px） | ✅ | ⏳ | DSH 原生界面；桌面视觉矩阵待人工验收（pending） |

必须区分两类结论：

1. **基础远程能力已验证**（V1 真实设备 + V2 真实公网冒烟：配对 → 会话 → 代理 DSH → WS → 撤销）；
2. **V2 新界面视觉验收**：Android Phone UI 已 PASS；iPhone / iPad / Desktop 完整矩阵 **pending 人工**。

## 代理能力（源码确认，与 DSH 基线一致）

| 能力 | 状态 |
|---|---|
| SPA / 静态资源透明代理 | ✅ 自动化通过 |
| `/api` HTTP POST（含大 body） | ✅ 自动化通过（假上游） |
| WebSocket `/api/events.mux`、`/api/events.host` | ✅ 自动化 + 真实冒烟（101 upgrade） |
| 插件 HMR EventSource `/plugins/events` | ✅ 自动化通过 |
| 上传/下载、Content-Disposition | ✅ 自动化通过 |
| Host/Origin/Fetch-Metadata 栅栏 | ✅ 自动化 + 真实（非 loopback 403） |
| 管理 RPC 公网不可达 | ✅ 真实（9 端点 404） |

## 自动化验证基线

- Root：typecheck PASS · 测试全绿 · build PASS
- Plugin：verify（host+client）PASS · 测试全绿 · build + client-boundary PASS
- 打包：tarball 审计通过（无 maps/绝对路径/敏感信息）

## 人工验收状态

- ✅ 已 PASS：配对生命周期真人验收；Android Phone UI 视觉验收；GitHub 真实 Device Flow 实机验证；Windows x64 真实 Quick Tunnel E2E（含 Ready 门禁、无 1033）。
- ⏳ Pending：Ready 门禁真人扫码验收（QR 一出现立即扫码、首次打开无 1033）；iPhone / iPad 物理设备；Desktop 视觉矩阵；V2 移动层完整 A–E 逐项矩阵。
