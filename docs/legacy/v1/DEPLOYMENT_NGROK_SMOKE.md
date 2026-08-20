> **⚠️ Legacy V1 文档**：本文描述 V1（ngrok 路径）的历史内容，仅作参考。V2 默认路径为 DSH 原生插件 + Cloudflare Quick Tunnel（`dsh plugin --profile web add dsh-remote-web-gateway`）。**不要按本文安装 ngrok**；请以 [README](../../../README.md) / [USER_GUIDE](../../USER_GUIDE.md) 为准。

# ngrok 第一版个人远程入口与手机实机验证

> 第一版已提供统一首次运行入口和本机“设置、状态与手机分享”页面。本页先给出推荐流程，再保留专家级手动命令。当前完成度与安全门禁以 [`RELEASE_V1_PLAN.md`](RELEASE_V1_PLAN.md) 为准。

该模式用于在不购买域名、不开放家庭入站端口的前提下，让 Android/iPhone/iPad 通过蜂窝网络访问当前 DSH Web UI。手机只需浏览器，不安装 ngrok、VPN 或客户端证书。当前单用户部署已加入登录自启、健康检查和崩溃恢复，可作为个人远程试运行入口。

公网 HTTPS 和 OAuth 由 ngrok 托管，免费开发端点可能有限额或提示页，国内运营商到海外边缘的可达性也不受本机控制。ngrok 官方建议生产部署使用自建 OAuth 应用；当前托管 GitHub OAuth 适合单用户试运行，正式长期入口仍应迁移到自建 OAuth、Cloudflare Access 或 Direct IP mTLS。

该模式依赖手机运营商到 ngrok 海外边缘以及 `idp.ngrok.com` 的稳定连接。2026-08-14 的真实国内移动网络测试曾进入 GitHub 授权页，但回跳出现 `ERR_NGROK_5504`，随后开发端点间歇不可达；同期电脑端检查正常。因此该模式可用于快速对照，不应在国内移动网络未经长时间实测时承担正式可用性承诺，也不要求用户通过 VPN 弥补入口设计。

## 安全边界

```text
手机浏览器
  → ngrok HTTPS + Microsoft/GitHub OAuth + 精确邮箱或 provider user ID 规则
  → ngrok 出站加密隧道
  → 127.0.0.1:8787 回环网关（随机机器凭据二次校验）
  → 127.0.0.1:3080 DSH
```

- DSH 和核心网关均只监听 `127.0.0.1`，不新增 Windows 防火墙入站规则。
- ngrok policy 先认证用户并拒绝非指定邮箱/用户 ID，再删除外来 relay header、注入本次随机机器凭据。
- 核心网关常量时间校验机器凭据，并在转发给 DSH 前删除该头。
- 所有认证后的路径和 WebSocket upgrade 透明转发，不建立 DSH 功能白名单。
- 随机凭据只写入被 `.gitignore` 排除的 `.tmp/ngrok-smoke/traffic-policy.yml`；停止脚本删除该文件。

## 首次配置

### 推荐入口

先在独立 PowerShell 或 Windows Terminal 中运行 `pnpm dsh web`，保持 DSH 自己运行在 `127.0.0.1:3080`。该前台终端可以最小化，但不能关闭或按 `Ctrl+C`；若使用 IDE 内置终端，关闭 IDE 也可能结束 DSH。然后在网关项目目录运行：

```powershell
.\scripts\Setup-NgrokGateway.ps1
```

脚本会检查 Windows、Node.js、DSH、运行依赖、构建产物、ngrok 配置、自启任务和运行状态；必要时引导选择 GitHub/Microsoft 精确身份。Windows x64 缺少 ngrok 时，交互模式会询问是否下载；源码目录缺少依赖时会询问是否执行 `pnpm install --frozen-lockfile`。非交互部署必须分别显式使用 `-InstallNgrok` 和/或 `-InstallDependencies`，不会静默下载。它不会启动、停止或修改 DSH。配置完成后打开同一个本机页面，页面同时负责首次设置提示、脱敏自检、扫码分享、会话设置、停止/卸载指引和故障说明。

普通个人用户不需要寻找或填写 GitHub 数字 ID：登录方式提示直接按回车（或输入 `1`）选择 GitHub，身份提示再次直接按回车（或输入 `1`）选择推荐的 `username`，然后输入电脑主人自己的 GitHub 用户名。脚本会显示核对到的账号，输入 `1` 或 `yes` 确认后才安装；最终保存的是该账号不可变的数字 ID。手机和平板不注册 ngrok，只使用这个被允许的 GitHub 账号登录。第一版只配置一个身份，但该身份可在电脑主人自己的多台浏览器设备上分别保留会话；不得把 GitHub 密码或已登录浏览器交给朋友共享。

自动安装也可单独运行：

```powershell
.\scripts\Install-NgrokTool.ps1
```

该脚本只接受 ngrok 官方文档给出的固定 `https://bin.equinox.io/.../ngrok-v3-stable-windows-amd64.zip` 来源；Equinox 由 ngrok 拥有并用于分发二进制。下载后必须满足 Windows Authenticode 状态 `Valid`、签名者为 `ngrok, Inc.`，且执行 `ngrok version` 报告 v3，才会原子安装到 `.tools\ngrok\ngrok.exe`。错误签名、错误发布者、错误架构或非 v3 都失败关闭；Authtoken 不参与下载或验证。官方来源说明见 [ngrok Windows device installation](https://ngrok.com/docs/guides/device-gateway/windows)。其他 CPU 架构应从 [ngrok Windows 下载页](https://ngrok.com/download/windows) 手动选择匹配包并核实签名。

日后重新打开该页面：

```powershell
.\scripts\Open-NgrokGatewayPage.ps1
```

页面优先监听 `127.0.0.1:8790`；若端口已占用，会自动选择后续空闲回环端口。该地址只供电脑主人本机查看，手机扫描页面里的 HTTPS 二维码访问公网入口。

页面的“日常管理与安全退出”同时列出重新打开/启动、脱敏状态、更换允许账号、停止和完全卸载命令。更换唯一允许登录的身份使用：

```powershell
.\scripts\Setup-NgrokGateway.ps1 -ForceReconfigure
```

该命令重新执行账号核对，电脑主人确认后替换本机私有身份配置并短暂重建网关/ngrok；旧远程连接会断开，分享页恢复后新规则即已生效，DSH 不会被停止或重启。高权限身份变更刻意不做成网页按钮，避免恶意本机网页或误触扩大配置控制面。

单台浏览器可通过公网地址下的 `/ngrok/logout` 清除当前 ngrok session。若设备已不在手边，电脑主人可在 ngrok Dashboard 的 **Traffic Policy → Identities** 撤销该身份；官方文档说明 Dashboard 删除该身份记录会立即使其全部 sessions 失效，之后仍可重新登录。该控制适用于所有 ngrok 计划；第一版不把 ngrok API token 接入本机分享页。参考 [OAuth logout 特殊路径](https://ngrok.com/docs/traffic-policy/actions/oauth#logging-users-out) 和 [Traffic Identities 会话撤销](https://ngrok.com/docs/traffic-policy/identities#revoke-sessions)。

### 找到 ngrok Authtoken

1. 登录 ngrok 控制台创建免费账号并获取 authtoken。
2. 在左侧选择 **Your Authtoken**，按图找到被遮罩的 token 和 **Copy** 按钮：

（ngrok 控制台 Authtoken 菜单位置图示已随 R08 V1 清理移除，仅作历史描述）

图中账号已匿名化、token 保持遮罩；真实 token 只能在电脑主人本机配置。
3. 只在本机 PowerShell 中执行，绝不要把 token 发到聊天或提交仓库：

```powershell
.\.tools\ngrok\ngrok.exe config add-authtoken "替换为本人的 token"
```

4. 若不用推荐入口，则手动构建网关：

```powershell
pnpm run build
```

本机系统 Node.js 不满足版本要求时，启动脚本会优先寻找 Codex 随附的 Node 24；其他机器可用 `-NodeExecutable C:\path\to\node.exe` 明确指定 `^22.19` 或 `>=24`。若 pnpm 已安装但 PATH/Corepack 解析到错误版本，可使用 `-PnpmExecutable C:\path\to\pnpm.cmd` 明确指定；Setup 不负责安装 Node.js 或 pnpm 本身。

第一次使用优先阅读 [`USER_GUIDE.md`](../../USER_GUIDE.md)；出现具体错误时按 [`TROUBLESHOOTING.md`](../../TROUBLESHOOTING.md) 查找，不要通过开放 3080、关闭 OAuth 或共享 token 绕过错误。

## 会话策略

默认无操作 8 小时或登录满 24 小时后要求重新进行 OAuth 登录；这只结束浏览器登录会话，不会停止网关。`idle_session_timeout` 表示没有活动多久结束会话，`max_session_duration` 表示无论是否持续活动都允许登录多久；`userinfo_refresh_interval: 1h` 会定期刷新身份资料并重新执行授权规则。ngrok 官方文档将前两项定义为 duration，但没有公布数值硬上限。

电脑主人可在同一个本机“设置、状态与手机分享”页的“会话安全”中修改，或在首次安装参数中使用 `-IdleSessionTimeout`、`-MaxSessionDuration`。第一版页面接受 1–168 小时整数，最长值必须不小于无操作值；168 小时（7 天）是本项目的保守安全上限，不代表 ngrok 只支持 7 天。保存后监督器会原子更新私有配置，短暂重启 ngrok/核心入口并轮换 relay 凭据，不停止或重启 DSH。当前浏览器可能需要重新连接或登录。

该设置只控制 OAuth 登录会话，不承诺一条 WebSocket 或手机标签页连续存活同样久。手机休眠、切网、运营商链路、端点重启和本机断网都可能更早断开，DSH 客户端应按原有逻辑重连；安全上不提供“永不过期”。官方语义参考 [OAuth Traffic Policy action](https://ngrok.com/docs/traffic-policy/actions/oauth)；修改端点 policy 后需要重启 agent/endpoint 的操作参考 [OAuth protection example](https://ngrok.com/docs/traffic-policy/examples/oauth-protection)。

ngrok 当前免费方案文档明确写明 tunnel 本身没有运行时长超时，可以在 agent、电脑和网络持续工作的前提下常驻；这与浏览器 OAuth 会话是两件事。免费方案仍有每月流量、请求、连接、活跃身份和并发 agent/endpoint 等配额，超额或服务策略变化会让入口提前不可用。不要把 Traffic Inspector 的日志保留小时数当成登录时长。发布或排障时以 [ngrok Pricing and Limits](https://ngrok.com/docs/pricing-limits) 和账户 Usage 页面当时显示为准。

## 启动、状态与停止

普通用户推荐直接运行统一首次设置：

```powershell
.\scripts\Setup-NgrokGateway.ps1
```

选择 GitHub 且邮箱设为私密时，在身份模式输入 `username`（推荐），再输入自己的 GitHub 用户名。脚本只调用固定版本的 GitHub 官方公开用户 API，不需要 GitHub token；它会显示返回的账号名和不可变数字 ID，只有电脑主人输入 `1` 或 `yes` 确认匹配后才继续安装。用户名只用于查询，最终授权规则仍保存数字 ID，避免用户名以后改名造成身份规则漂移。查询失败、返回账号不匹配或拒绝确认时不会改变网关身份配置。

当前交互向导也接受数字菜单：登录方式和 GitHub 身份模式直接回车均使用推荐默认值，账号确认可输入 `1`。`id` 和 GitHub `email` 只保留给明确知道 ngrok identity 行为的高级用户；GitHub 邮箱可能因私密邮箱设置而无法匹配，向导会发出警告。

需要先单独核对时可运行：

```powershell
.\scripts\Resolve-GitHubProviderUserId.ps1 -Username 'your-github-login'
```

不要把输出的数字 ID 当成密码；它不是秘密，但真实账号标识仍不应写入仓库、截图或公开故障日志。以下 `Start-NgrokSmoke.ps1` 命令保留给专家手动启动和排障。

Microsoft 登录示例：

```powershell
.\scripts\Start-NgrokSmoke.ps1 -Provider microsoft -AllowedEmail 'owner@example.com'
```

GitHub 登录示例：

```powershell
.\scripts\Start-NgrokSmoke.ps1 -Provider github -AllowedEmail 'owner@example.com'
```

GitHub 私密邮箱账号不能使用 ngrok 托管 OAuth 的邮箱白名单。此时使用 GitHub 公共 API 可核对的不可变数字用户 ID，不需要关闭 GitHub 的私密邮箱设置：

```powershell
.\scripts\Start-NgrokSmoke.ps1 -Provider github -AllowedProviderUserId '12345678'
```

`AllowedEmail` 与 `AllowedProviderUserId` 必须且只能指定一个；用户 ID 模式目前只允许 GitHub。不要用可改名的显示名称或用户名直接代替数字 ID；统一 Setup 的 `username` 模式会先解析并要求确认，再转换为数字 ID。

脚本仅在以下门禁全部通过后输出唯一 HTTPS 地址：ngrok 账号有效、托管端点创建成功、Node 版本满足要求、回环网关健康。手机关闭 Wi-Fi 后打开该地址，完成同一身份提供方登录；若出现 ngrok 开发提示页，先确认访问，再进入登录流程。

查询状态不会访问或记录 DSH 内容：

```powershell
.\scripts\Get-NgrokGatewayStatus.ps1
```

长期运行建议安装当前用户登录任务。真实身份选择器只写入 `.private/ngrok-gateway.json`，目录 ACL 仅允许当前用户和 SYSTEM；ngrok authtoken 仍保留在 ngrok 自己的用户配置中：

```powershell
.\scripts\Install-NgrokGatewayAutostart.ps1 `
  -Provider github `
  -AllowedProviderUserId '12345678' `
  -StartNow
```

任务以当前用户、Limited 权限在登录后运行监督器。监督器每 15 秒验证 DSH、回环网关、ngrok 进程、本地 agent API 与发布 URL；只恢复网关和 ngrok，绝不启动、停止或修改 DSH。电脑重启后仍需先登录 Windows，并确保 DSH 自己已启动；DSH 尚未就绪时监督器会安全重试。

安装器不会重写一个已经存在但无法精确验证的 `.private` ACL。若因此失败，不要授予 Users/Everyone 或删除私有配置；按照 [`OPERATIONS.md`](../../OPERATIONS.md) 的“`.private` ACL 定点恢复”流程，在电脑主人明确批准后只修复该固定目录，再重新运行安装。

Setup 和每次入口启动都会先运行本地 ngrok 信任复验；只有 Authenticode 有效、发布者为 `ngrok, Inc.` 且报告 v3 版本的文件才会继续执行。可用 `Test-NgrokTool.ps1` 做只读诊断；验证失败时使用 Setup 的显式 `-InstallNgrok` 路径替换，不能跳过验签。

若出现 `ERR_NGROK_5504`，ngrok 的含义是认证流程未及时完成：从端点重新发起一次完整登录，并避免在提供方授权页长时间停留。若端点本身随后反复不可达，而电脑端仍能得到 OAuth `302`，应记录为运营商国际链路不稳定并改测国内公网直连或其他可控入口，不要要求用户安装代理软件。

停止监督器和当前远程入口，但不停止 DSH：

```powershell
.\scripts\Stop-NgrokGateway.ps1
```

删除开机任务和本机私有配置；加 `-StopRuntime` 才同时停止当前入口：

```powershell
.\scripts\Uninstall-NgrokGatewayAutostart.ps1 -StopRuntime
```

底层停止脚本通过 PID、进程名和启动时间三项匹配后关闭本次 ngrok/Node 进程，避免误杀复用 PID，并删除本次机器凭据文件。所有生命周期脚本都不停止或重启 3080 上的 DSH。

## 实机最小冒烟顺序

1. 登录、刷新、关闭并重新打开标签页。
2. 首页和插件静态资源无错误，Workspace 浏览器可见。
3. 打开已有 Session，检查模型、推理强度和历史消息。
4. 发送一条无工具消息并观察流式输出、停止和重连。
5. 上传一张测试图片，下载/导出一个测试 Session。
6. 进入设置和插件列表但不要修改敏感凭据。
7. 切换前后台、旋转屏幕、弹出软键盘，记录遮挡或断线。

每项结果、设备、系统与浏览器版本写入 `docs/COMPATIBILITY.md`；未经实机验证的能力继续标记为待测。

## 已验证的恢复行为

2026-08-14 在真实在线入口上两次强制终止回环网关进程后，监督器分别在 16 秒和 22 秒内轮换网关、ngrok 和随机 relay 凭据并恢复相同公网 URL；故障前后的 DSH PID 完全一致。该演练证明网关/隧道进程崩溃可自动恢复，不代表电脑关机、休眠、宽带中断或 ngrok 海外服务故障时仍然可达。
