# 项目状态（V2）

> 最后更新：2026-08-28（v0.2.2 Release Closure — R18）

## 当前阶段

- **阶段：V2 `0.2.2`（macOS 支持 + 更新 UX + 配对认证跳转）已发布** — 功能开发与 Release Closure（R18）完成；`npm publish --tag latest`（`latest: 0.2.2`）、`release/v0.2.2` + `v0.2.2` tag、GitHub 正式 Release 均已落地。
- **状态：Stable Release 已发布**。`0.2.2` 已收口；CHANGELOG 正式化；当前 npm `latest: 0.2.2`。
- 剩余人工验收：darwin（macOS x64/arm64）真机端到端、iPhone / iPad / Desktop 视觉矩阵（见 COMPATIBILITY.md）——均不影响已发布的 Stable。

## 已确认事实（V2）

- DSH 原生插件：`dsh plugin --profile web add dsh-remote-web-gateway` 安装后，真实 `dsh web` 可加载 host + client bundle（隔离 scratch 验证）。
- 默认路径为 **Cloudflare Quick Tunnel**；V1 的 ngrok 路径已标记为 Legacy。
- 真实公网冒烟（R04，Windows x64）：配对 → 设备会话 → 代理 DSH → WebSocket 101 → 撤销 → 停止/重启隧道 URL 轮换，全部通过。
- 供应链：cloudflared `2026.8.2` 固定版本 + 官方 SHA-256，每次启动复验；PATH 候选必须 Authenticode（Cloudflare 签名）才执行。
- 管理 RPC 仅 loopback（DSH 官方 fence + 网关 deny 双重）；公网 9 个管理端点全部 404。
- 更新器：npm latest 为版本来源、GitHub Release notes 为更新说明；24h 自动检查 + 手动强制；应用后版本复验；默认不静默更新；**不自动重启 DSH**。
- GitHub Device Flow：已实现（空 scope、令牌不落盘、流有界）；**官方 OAuth App public Client ID 已内置**（`Ov23liTQU2c8uvhMHoqm`，Enable Device Flow 已开启），**真实 Device Flow 实机验证通过**（2026-08：真实设备码签发 → 授权 → 数字身份绑定（已脱敏）→ 真实公网 Quick Tunnel 上的 GitHub 登录 → 签发可撤销 Device Session → 撤销后 401）。

## 自动化验证基线

- Root：typecheck PASS · 249/249 测试 · build PASS（R08 移除 7 个 V1 测试文件后的计数；v0.2.2 基线上调）
- Plugin：verify（host+client）PASS · 229/229 测试 · build + client-boundary PASS
- `npm pack`：tarball 审计通过（LICENSE/NOTICE/lib/client/vendor/cordis.patch/package.json；无 maps/绝对路径/file:/workspace:/link:/node_modules/tests/secret）；v0.2.2 = 67 文件 / 157.0 kB
- 隔离 scratch 安装 + 真实 DSH 加载：PASS（`0.2.0-rc.1`）

## R06C4D（Quick Tunnel Ready Gate — 防首次扫码 1033）

- ROOT CAUSE：`parseTunnelUrl` 命中 hostname 即置 phase=`ready` 并调用 `onReady`；runtime 随即发放初始 Pairing Ticket。但 Cloudflare 的 hostname 横幅明确写着 "it may take some time to be reachable" —— Edge 尚未注册 connector 时首次请求返回 1033。真实 2026.8.2 实测：本机 hostname→registered 间隔曾达 **23–26 秒**（DNS 抖动），窗口真实存在且可能很长。
- 修复：**两阶段启动** —— hostname 已知 → phase=`connecting`（UI 显示「正在建立安全连接…」+ 停止按钮，**不显示 QR/配对码/已开启**）；cloudflared 自身输出 `Registered tunnel connection`（真实日志结构，非硬编码示例字符串）→ 才 phase=`ready` + `onReady` + 初始 Ticket。hostname ≠ ready。
- Ready timeout 默认 60s（依据：健康网络秒级、本机实测最差 23-26s）；超时 fail-closed（phase=error、杀子进程、无 Ticket、无孤儿）。stop-before-ready 竞态已处理（无 late-ready、无 Ticket）；connecting 中子进程退出 → exit-before-ready。并发 start 仍单飞。
- 真实 E2E（3210）：hostname t=6.7s → ready t=32.6s（间隔 25.9s）→ Ticket 恰在 ready 后发放 → **READY 后首次公网请求 HTTP 200、无 1033** → stop 无孤儿。
- 冻结项零改动：下载器/代理/慢源门、Phone UI（R06C4C1）、Pairing 语义（仅初始 Ticket 时机后移）、GitHub/Updater/Device Session。

## R06C4C1（手机识别同步化 — Code Review 修正）

- 删除异步 UA-CH high-entropy 探测（`getHighEntropyValues` / `formFactor`）；手机分类恢复为 **100% 同步 / 100% 本地 / 首帧确定 / 会话内永不翻转**（无 Promise、无订阅、无后续 flip）。
- 规则不变：Explicit Tablet（iPad UA 或 iPadOS Safari MacIntel+multi-touch）> Explicit Phone（UA-CH mobile=true / iPhone|iPod / Android+Mobile）> Unknown fallback（shortSide<560 且 coarse）；明确 Phone 尺寸门 <600；尺寸源 `Math.min(screen.width, screen.height)`。
- 代码面：`detect.ts` / `detect-browser.ts` 中无 `getHighEntropyValues` / `formFactor` / `formFactors` / `Promise` / `async`（源码扫描测试锁定）；客户端 bundle 同样验证为无。
- Phone UI 外观与 R06C4B 配对生命周期均未改；R06C4C 17 例分类矩阵 + UA 变体 + 同步契约测试全绿（plugin 145/145）。

## R06C4C（手机识别最终规则）

- 原严格双门禁（`devicePhoneSignal && shortSide < 600`）已由最终规则取代：**Explicit Tablet > Explicit Phone > Unknown fallback**。
- Explicit tablet（formFactor=tablet / iPad UA / iPadOS Safari MacIntel+multi-touch）→ 原生 DSH UI；`userAgentData.mobile===false` 与「Android 无 Mobile」**均不算 tablet**（归 unknown）。
- Explicit phone（UA-CH mobile=true / iPhone|iPod UA / Android+Mobile 双 token）→ shortSide < 600 → Phone UI。
- UNKNOWN fallback：shortSide < 560 **且** pointer coarse → Phone UI（救回被精简 UA 的真实手机；阈值比明确手机更严格以降低小平板误判）。
- 尺寸源 = `Math.min(screen.width, screen.height)`（CSS px），分类一次性完成，**不受 viewport 变化（窗口缩窄/键盘/drawer/地址栏/innerHeight）影响**。
- Phone Enhancements（mobile CSS + phone chrome + drawer overlay）整体由 `isPhone` 门控：非手机（含窄窗口桌面、平板）**完全使用 DSH 原生 UI**，不注入任何插件样式。Phone UI 外观未改；R06C4B 配对生命周期未改。
- 分类矩阵 17 例 + UA 变体全部 PASS（`plugin/test/phone-detect.test.ts`，30 项）。

## R06C4B（配对凭证生命周期）

- 真人确认的两个 UX 问题：消费后仍显示 QR/配对码/倒计时（误导）；Settings 重挂载自动生成新 Ticket（BUG）。
- ROOT CAUSE：客户端 mount effect 在 `ticket === null` 且隧道 READY 时自动调用创建 RPC `pairingRotate`；`ticket` 状态每次 remount 归零 → 每次进入「远程控制」都生成新 Ticket。
- 修复：**Host 成为 Ticket 状态权威** — 状态机 `none / active / consumed / expired`；读取 RPC `pairingStatus`（READ-ONLY，永不创建）与创建 RPC `pairingRotate`（仅用户点击「生成新的配对码」）完全分离；首次启用由 Host 在 `tunnelStart` 成功后发放唯一初始 Ticket；Stop/重启 = 新生命周期；Revoke 与 Ticket 完全解耦；倒计时以 Host `expiresAt` 为权威。
- UI：consumed →「设备已成功配对」+ 生成按钮；expired →「配对码已过期」+ 生成按钮；不再显示过期/已用的 QR/配对码/倒计时。
- 回归：组件级 remount 测试（mount→unmount→remount 不创建 Ticket，`pairingRotate` 0 次调用）；Host 级 consumed/expired 状态无 secret/code；`source-too-slow` 等 R06C4A 行为全部保持。

## 人工门禁（已 PASS 项）

验收矩阵与逐项清单见 [COMPATIBILITY.md](COMPATIBILITY.md) 与各轮验收报告（reports 目录）：Windows Host、Android、iPhone、iPad portrait/landscape、Desktop ≥1440、设备安全、隧道生命周期、更新 UI、GitHub 真实 Device Flow（已通过实机验证）。
R06C4B（3208）✅、R06C4C1（3209）✅、R06C4D（3211）✅ 均已 PASS；剩余 iPhone / iPad / Desktop 视觉矩阵待人工验收。

## R08 — V2 Release Cleanup

- 中文 README / USER_GUIDE（维护者 R07 后人工定稿 + 已插入最终图片）为内容基线；英文 README_EN / USER_GUIDE_EN 结构、章节顺序、卖点、安全边界、图片位置全部对齐（复用同一套中文 UI 图片，不复制、不新建 *-en.png）。
- 用户安装文案收口：README / README_EN / USER_GUIDE / USER_GUIDE_EN 主安装路径只保留 `dsh plugin --profile web add dsh-remote-web-gateway` 一条命令；RC / tgz / 测试安装方式不再出现在用户文档（见下方「RC 历史安装记录」）。
- V1 遗留清理（证据确认后删除，业务代码零改动）：V1 运行时 `src/`（direct-edge / share-server / session-policy 簇）7 文件、V1 测试 7 文件、`scripts/` 16 个 ngrok/生命周期 PS1、`deploy/` 3 个部署模板、`patches/`（rc.5 图片选择器补丁）、`assets/ngrok-authtoken-guide.png`、`docs/assets/首页Hero图英语.png`（维护者已决定不保留英文图片套）、root `qrcode` / `@types/qrcode` 依赖与 4 个 V1 入口脚本；root `build` 改为先清空 `dist/` 再编译，避免 V1 残留进入发布包。
- 验证：Root typecheck / 236 测试 / build PASS；Plugin verify / 151 测试 / build + client-boundary PASS；`npm pack --dry-run` 无 V1 文件、无 sourcemap。

## R09 — Release Branch & RC Prep

- V1 冻结：`maintenance/v1` 分支 + annotated tag `v0.1.0`（owner 确认的 V1 版本号），均指向 V1 committed HEAD `b034d2e`；本轮不 push。
- V2 release 分支：`release/v0.2.0`（起点 V1 HEAD，携带全部 V2 工作）；两个本地 commit：`feat: rebuild remote gateway as native DSH plugin`（V2 完整实现）→ `chore: prepare v0.2.0-rc.2`（版本升级 + CHANGELOG）。
- 版本：root / plugin 均升级到 `0.2.0-rc.2`；CHANGELOG 新增 `[0.2.0-rc.2] - 2026-08-20` 用户条目；COMPATIBILITY / 本文件版本表述同步。
- 发布前 Gate 全部 PASS（root/plugin typecheck·test·build、`npm pack --dry-run`、docs links/anchors、卫生扫描）；`npm publish` / push / GitHub Pre-release 待 owner 批准后执行。
- 理想本地结构：`main` → V1 HEAD；`maintenance/v1` → V1 HEAD；tag `v0.1.0` → V1 HEAD；`release/v0.2.0` → V2 RC commit。

## R10 — 首个公开 RC 网络发布

- 已推送：`maintenance/v1`（→ V1 HEAD `b034d2e`）、annotated tag `v0.1.0`（→ `b034d2e`）、`release/v0.2.0`（→ `85304d8`）、annotated tag `v0.2.0-rc.2`（→ `85304d8`）。`main` 保持 `b034d2e` 未动。
- `dsh-remote-web-gateway@0.2.0-rc.2` 已真实发布到 npm registry（owner 终端 OTP 发布），dist-tags：`latest: 0.2.0-rc.2`（npm 首次发布自动创建，owner 接受临时重叠）+ `rc: 0.2.0-rc.2`。
- registry 全新安装链验证 PASS；GitHub Pre-release `v0.2.0-rc.2` 已由 owner 创建（prerelease=True、assets=0）。

## R11 — v0.2.0 Stable Release

- **RC 验收结论（owner 正式宣布）**：`v0.2.0-rc.2` 外部灰测 **PASS**。朋友真实环境：通过 npm Registry 一键安装 rc.2 → 插件正常加载 → Remote Control 正常开启 → 手机连接正常 → 配对正常 → Device Session 正常 → 凭证 / 设备授权可正常撤销。
- 灰测期间曾出现一次安装异常，最终根因：**朋友的 DSH 本体源码此前被其它第三方插件修改**，处于非官方 / 被修改状态；恢复官方 DSH 后 rc.2 安装与运行全部正常。**该问题不是 dsh-remote-web-gateway RC 缺陷，不阻塞 stable**（已同步到 TROUBLESHOOTING.md 排障说明）。
- 本轮完成：版本收口 `0.2.0`、四个用户文档收口（只保留 Stable 安装命令）、CHANGELOG 正式化、Stable Release Gate 全部 PASS、`release/v0.2.0` 并入 `main`（merge commit `release: v0.2.0`）、annotated tag `v0.2.0`、npm stable 发布（`latest: 0.2.0`）、Updater RC → Stable 路径验证 PASS、GitHub 正式 Release 创建。

## R15 — v0.2.1 Release Preparation Audit（只读）

- 只读审计确认 R13/R14 改动面完整（8 文件修改 + 6 新增路径，+392/−27）；HEAD 仍为 `acb7b38`（`release: v0.2.0`）。
- 唯一范围外改动 `docs/assets/social-preview.png`（发布提交后约 2 小时被压缩优化，1.5MB→236KB）经 owner 决策**还原为 HEAD 版本**，不进入 v0.2.1。
- 验证基线实测：root typecheck + 236/236、plugin verify + 192/192、build + client-boundary、pack 65 文件全部 PASS；结论无代码/测试阻塞。

## R16 — v0.2.1-rc.1 准备（Mobile Experience Update）

- 版本：root / plugin 均升级到 `0.2.1-rc.1`；CHANGELOG 新增 `[0.2.1-rc.1] - 2026-08-21` 条目；COMPATIBILITY / SECURITY / THREAT_MODEL / 本文件版本表述同步。
- 功能面：R13 活动会话常显侧边栏入口（吸收上游 dsh-web-mobile v1.5.0 MobileNavToggle 设计思想）+ R14 手机端工作区目录选择器（只读 `list`、设备会话鉴权、桌面零改动）。
- 发布前 Gate 全部 PASS（root/plugin typecheck·test·build、client-boundary、`npm pack --dry-run` 65 文件 / 0.2.1-rc.1）；`npm publish` / push / GitHub Pre-release 待 owner 批准后执行。

## R14.3 — Mobile Workspace Picker UX Correction & Visual Polish

- 产品模型修正：移动/平板 picker 首屏从 Host home 改为虚拟「此电脑」；Windows 通过逻辑盘清单展示全部盘符，进入盘符后仍使用原 fully-qualified `list` 导航与当前目录选择路径。
- 导航与布局：完整 breadcrumb（此电脑 > 盘符 > 目录）、显式返回、目录/盘符图标、成功换层后 `scrollTop=0`；sheet 固定为 header + 独立滚动 content + footer，平板增加 24px 安全边距居中布局。
- 真机样式根因修复：breadcrumb `<nav>` 增加显式 `role="navigation"`，避免 phone settings-dialog 通用 CSS 把 picker 错改成 absolute/横向布局并隐藏 header。
- API 影响：`/dsh-workspace-browse` channel、`list` 方法、鉴权、绝对路径请求不变；仅缺省首屏响应扩展 `kind` 判别，并以 `path:null` 表示不可选择的虚拟计算机根。
- 最终自动化：root typecheck + **236/236** + build PASS；plugin host/client typecheck + **222/222** + build + client-boundary PASS。
- Visual Acceptance：真实 DSH Web + 受控浏览器设备仿真，360×800、1024×1366、1366×1024 全部 PASS；首次根页、D:、D:\\dev、选择当前目录、返回上级、取消均完成，证据见外部 `R14_3_visual`。
- 冻结项：`src/gateway.ts`、device-session、认证、设备授权、DSH 源码、桌面 directory-flow 注册均未修改；未 publish / push / release。

## R17 — v0.2.1 Release Closure

- 版本收口：root / plugin `0.2.1-rc.1` → `0.2.1`；CHANGELOG 新增 `[0.2.1]` 正式稳定版条目（规范五节）；SECURITY / COMPATIBILITY / 本文件版本表述同步；README / README_EN 无版本号表述，本轮未修改。
- Release Closure Audit 全部检查通过（版本一致性、Git 状态、npm pack 产物审计、文档覆盖、发布安全），详见外部报告 `R15_RELEASE_CLOSURE_AUDIT.md`。
- `npm publish --tag latest`（`0.2.1` > `0.2.0`，正常升级，不覆盖错误版本）/ push / GitHub Release 待 owner 批准后执行。

## R18 — v0.2.2 Release Closure

- 版本收口：root / plugin `0.2.1` → `0.2.2`；CHANGELOG 新增 `[0.2.2]` 正式稳定版条目（规范五节）；COMPATIBILITY / OPERATIONS / 本文件版本表述同步；README / README_EN 无版本号表述，本轮未修改。
- 主要内容：
  - **macOS**：darwin `cloudflared` 以 `.tgz` 分发，新增「固定版本 + SHA-256 校验 → 解压为单个 `cloudflared` → `--version` 复验」，修复安装时报 `unsupported-platform`（mac 无法使用的根因）。
  - **更新 UX**：npm 注册表不可达时回退 GitHub Releases 只读信号（被墙仍可见最新稳定版）；更新卡片文案区分「当前已经是最新版本」与「检查更新失败，请稍后重试」；「检查更新 / 稍后 / 绑定 GitHub / 解除绑定 / 保存设置」改 outline 样式。
  - **配对认证跳转（R07）**：配对新设备成功改为跳转 DSH `authenticatedUrl`（含 launch token）一次拿齐网关层 + DSH 层双重会话，修复手机扫码后 401「dsh web authentication required; reopen the URL printed by dsh web」无法进入 DSH。
  - **细节**：修复更新卡片「稍后」错误显示「正在检查更新…」；设置导航「远程控制」图标改为 DSH 原生镂空窗口图形；远程控制区「停止 / 复制地址 / 停止远程控制 / 撤销 / 撤销全部设备」按钮统一 outline。
- 测试：root typecheck + **249/249** + build PASS；plugin host/client typecheck + **229/229** + build + client-boundary PASS。
- 发布：`npm publish --tag latest`（`0.2.2` > `0.2.1`）成功，dist-tags `{ rc: 0.2.0-rc.2, latest: 0.2.2 }`；`release/v0.2.2` + annotated tag `v0.2.2` 已推送；GitHub 正式 Release 已创建（正式版，非 pre-release / draft）。
- 验收说明：darwin 真机端到端（隧道启动 / 配对 / DSH 访问）仍待 Mac 人工验收，COMPATIBILITY 中 darwin 行「已验证」仍为 ❌；Windows x64 仍为唯一 `validated: true` 平台。

## RC 历史安装记录（维护者 / 历史参考）

RC 精确安装命令只作为**历史记录**保留在这里（以及 CHANGELOG 历史条目与 GitHub Pre-release `v0.2.0-rc.2`），**不再进入**普通用户 README / USER_GUIDE：

```bash
dsh plugin --profile web add dsh-remote-web-gateway@0.2.0-rc.2
```

- `0.2.0-rc.2` 为首个公开 npm 预发布（Pre-release），已被正式稳定版 `0.2.0`（npm `latest`）取代；npm registry 仍保留 rc.2（不删除，作为历史版本供回退参考）。
- 普通用户安装路径见 [README](../README.md) / [USER_GUIDE](USER_GUIDE.md)，只展示稳定命令。

## Legacy V1 状态

V1（ngrok 路径）的完整过程记录与结论保留在历史文档（`legacy/v1/V1_COMPLETION_AUDIT.md`、`legacy/v1/DEPLOYMENT_NGROK_SMOKE.md`、`legacy/v1/RELEASE_V1_PLAN.md`、`legacy/v1/CLEAN_INSTALL_REHEARSAL.md`、`MOBILE_ACCEPTANCE.md` 等），并统一标记为 Legacy。V2 不再默认使用 ngrok。
