# 兼容性清单（V2）

> 状态含义：
> - `实现支持` = 源码/结构就绪，映射与下载验证通用（不代表真实验证）；
> - `已验证` = 有真实设备/真实公网/真人证据；
> - `未验证` = 尚无真实平台证据（不宣传为支持）。

## 固定源码基线

- DSH 固定源码（本机验收基线）：`99f6f02fecdb7dff40c3fbc9470f5907c29f74ca`（tag `dsh-v0.1.0-rc.7`）
- DSH Remote Web Gateway V2：`0.2.2`（macOS 支持 + 更新 UX + 配对认证跳转 + 按钮/图标适配）
- 插件兼容声明（peer）：DSH `0.1.0-rc.5+` 客户端包 / cordis `^4.0.1`

## Host（运行插件 + 隧道的电脑）

| 平台 | 实现支持 | 已验证 | 说明 |
|---|---|---|---|
| Windows x64 | ✅ | ✅ | 真实公网 Quick Tunnel 冒烟 + 真实 DSH 插件加载 + 真实 E2E（配对→会话→代理→WS→撤销）；主要真实验证平台 |
| Windows ia32 | ✅ | ❌ | resolver prepared：官方 asset 映射存在，无实机证据 |
| macOS x64 / arm64 | ✅ | ❌ | resolver prepared：官方 asset 为 `.tgz`；已实现「固定版本 + SHA-256 校验 → 解压为单个 `cloudflared` → `--version` 复验」（v0.2.2）；darwin 真机端到端仍 pending 人工 |
| Linux x64 / ia32 / arm / arm64 | ✅ | ❌ | resolver prepared：官方 asset 映射存在，无实机证据 |

- **不宣传「Windows / macOS / Linux 全平台完整支持」**。仅 Windows x64 经过端到端验证。
- 远程端（手机/平板）**只需要浏览器**，不下载、不运行 cloudflared。

## Remote browser（远程访问端）

| 平台 | 实现支持 | 已验证 | 说明 |
|---|---|---|---|
| Android（Phone） | ✅ | ✅ | **已真实验证**：V1 时代真实设备完成基础远程能力（认证→DSH UI）；V2 Phone UI 真机视觉验收 PASS（R06C4C/C1）；R14.3 工作区选择器在真实 DSH Web + 受控浏览器 360×800 设备仿真下完成「此电脑」盘符根、D:\\dev 二级目录、选择/返回/取消与固定 footer 视觉验收 PASS；完整横屏/键盘/上传下载矩阵仍待补录 |
| iPhone | ✅ | ❌ | 检测与 Phone UI 实现存在；**没有真实 iPhone 验收就不能写真实验证**（pending 人工） |
| iPad / 平板 | ✅ | ❌ | DSH 主界面保持原生；仅添加工作区使用触屏 browse picker。R14.3 真实 DSH Web + 受控浏览器 1024×1366 / 1366×1024 设备仿真视觉 PASS（居中 720px、24px 安全边距、footer/列表无裁剪）；物理 iPad/Android tablet 仍 pending，不计入「已验证」 |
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

- Root：typecheck PASS · 249/249 测试 · build PASS
- Plugin：verify（host+client）PASS · 229/229 测试（15 文件）· build + client-boundary PASS
- 打包：tarball 审计通过（无 maps/绝对路径/敏感信息）；`npm pack --dry-run` 67 文件 / 157.0 kB（0.2.2）

## 人工验收状态

- ✅ 已 PASS：配对生命周期真人验收；Android Phone UI 视觉验收；GitHub 真实 Device Flow 实机验证；Windows x64 真实 Quick Tunnel E2E（含 Ready 门禁、无 1033）；R13 活动会话常显侧边栏入口；R14 手机工作区目录选择器（模拟器 E2E 9/9，含撤销后 401）。
- ⏳ Pending：Ready 门禁真人扫码验收（QR 一出现立即扫码、首次打开无 1033）；iPhone / iPad 物理设备；Desktop 视觉矩阵；V2 移动层完整 A–E 逐项矩阵。
