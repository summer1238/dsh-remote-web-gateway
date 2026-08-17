# 运行、开机恢复与故障处理

## 日常状态

```powershell
cd D:\dev\dsh-remote-web-gateway
.\scripts\Get-NgrokGatewayStatus.ps1
```

`healthy` 表示核心远程运行链路健康：

- DSH 在 `127.0.0.1:3080` 响应；
- 核心网关健康端口 `127.0.0.1:8788` 响应；
- 状态文件中的 Node/ngrok PID、进程名和启动时间一致；
- ngrok 本地 agent API 响应并发布状态文件记录的 HTTPS URL。

状态检查不向公网发起探测，因此国内网络无法直接访问 ngrok 时不会误杀一条仍可供海外手机使用的健康隧道。

`productReady` 在 `healthy` 基础上还要求本机统一设置/分享页健康；`shareReady` 和 `shareAddress` 给出该页面的脱敏状态和实际回环地址。日常打开页面使用：

```powershell
.\scripts\Open-NgrokGatewayPage.ps1
```

分享页优先使用 `127.0.0.1:8790`，冲突时自动选择后续空闲回环端口。核心网关和健康检查端口也会在启动时成对寻找空闲回环端口；DSH 端口始终固定为 `127.0.0.1:3080`。

页面“会话安全”显示监督器实际采用的 OAuth 无操作/最长登录时长。保存 1–168 小时整数后，会先二次确认，再由监督器消费本地原子请求并重建入口；这会让远程连接短暂断开并轮换 relay 凭据，但不会管理 DSH。最长值必须不小于无操作值。页面显示“正在应用”时不要重复提交；若长期不生效，检查监督器是否已由当前版本安装并运行。

## 自动恢复边界

计划任务 `DSH Remote Web Gateway` 在当前 Windows 用户登录后，以 Limited 权限启动 `Watch-NgrokGateway.ps1`。监督器每 15 秒检查一次；网关或 ngrok 异常时，先用三元进程身份安全清理本轮状态，再生成新的 256 bit relay 凭据并恢复同一个账户开发 URL。

监督器刻意不管理 DSH：

- DSH 未启动时持续等待，不自动运行未知开发命令；
- DSH 重启期间网关不会被视为可用，DSH 恢复后监督器恢复入口；
- DSH 始终只监听 `127.0.0.1:3080`。

电脑关机、休眠、注销或断网时公网入口不可用。恢复联网和登录后任务会启动；DSH 仍需按电脑端原有方式运行。手机浏览器被系统冻结后，重新回到标签页由 DSH WebSocket 客户端重连；OAuth 会话过期时重新登录。

使用源码项目启动 DSH 时，`pnpm dsh web` 是前台 Web 服务进程：承载它的终端必须保持打开（可以最小化）。关闭终端、按 `Ctrl+C`，或关闭承载该终端的 IDE，通常会结束 3080 服务；“其他开发任务仍在运行”不等于 DSH Web 服务仍在监听。网关只等待和报告状态，不会自动重启该命令。

## 日志与本地文件

- `.tmp/ngrok-smoke/state.json`：当前子进程身份、身份规则类型和公开 origin，不重复保存账号标识；
- `.tmp/ngrok-smoke/traffic-policy.yml`：本轮随机 relay 凭据和精确身份规则，ACL 限当前用户与 SYSTEM，停止时删除；
- `.tmp/ngrok-supervisor/supervisor.log`：仅记录生命周期事件，不记录请求、身份值或 DSH 内容；
- `.tmp/ngrok-supervisor/supervisor.log.1`：监督器日志达到 1 MiB 时保存的单个轮换备份，下一次轮换覆盖；
- `.tmp/ngrok-supervisor/share.json`：当前本机设置/分享页的回环地址、进程身份和启动时间；
- `.tmp/ngrok-supervisor/session-policy.request.json`：分享页写入、等待监督器消费的一次性会话更新请求，只含有界时长和请求时间，原子创建且不能被并发覆盖；
- `.private/ngrok-gateway.json`：身份选择器和非秘密运行参数，ACL 限当前用户与 SYSTEM；
- ngrok authtoken：由 ngrok 自己的用户配置管理，不进入本项目。

`.tmp/`、`.private/` 和 `.tools/` 均被忽略，不应复制到代码仓库或聊天。

ngrok Dashboard 的 Traffic Policy 原文会同时显示精确身份规则和私有 relay Authorization 值。不要截图、复制或分享该页面；若已暴露，视 relay 凭据为泄漏，在用户批准的维护窗口受控重建入口完成轮换。不能只打码邮箱后继续分享，因为 Authorization 行本身就是秘密。

## 全新安装演练前只读清单

准备清理本机网关配置、模拟普通用户首装前，必须先运行：

```powershell
.\scripts\Get-CleanInstallRehearsalReadiness.ps1
```

该命令不读取身份配置或 Authtoken 内容，不停止服务、不创建备份，也不移动/删除文件；它只列出固定目标并核对 3080 HTTP/回环监听、计划任务、`.private` ACL、用户 ngrok 配置、工具、依赖和构建存在性。必须由电脑主人自己的 PowerShell 得到 `readyForMaintenanceApproval=true`，再按照 [`CLEAN_INSTALL_REHEARSAL.md`](CLEAN_INSTALL_REHEARSAL.md) 展示精确目标并另行批准维护。受限上下文无法查询 CIM 或 ACL 时返回 false，不能绕过。

## 停止与撤销

```powershell
# 停监督器和入口；保留登录自启任务
.\scripts\Stop-NgrokGateway.ps1

# 删除登录自启任务和私有配置，并停止入口
.\scripts\Uninstall-NgrokGatewayAutostart.ps1 -StopRuntime
```

若手机丢失或浏览器会话需要立即撤销，在 ngrok Dashboard 的 Traffic Policy → Identities 中撤销对应身份；ngrok 当前 Dashboard 操作会使该身份的全部 sessions 立即失效。需要让所有设备立刻无法连接时再运行停止命令。OAuth 账号本身被接管时，还需在 GitHub/Microsoft 撤销 ngrok 授权并修改账号安全设置。

## `.private` ACL 定点恢复

安装器只在首次创建 `.private` 时设置权限。若目录已经存在，它只读核对“关闭继承、当前 Windows 用户与 SYSTEM 两条 Allow/FullControl”这一精确模型；无法读取或规则不一致时失败关闭，不会尝试原地放宽或重写。

只有电脑主人明确批准修复固定的 `D:\dev\dsh-remote-web-gateway\.private` 后，才可在项目根目录运行：

```powershell
.\scripts\Repair-NgrokGatewayPrivateAcl.ps1
```

该脚本为 High impact 并要求确认；目标路径写死且会再次校验，只重置该目录树的所有权/DACL，保留文件内容，最终只留下当前 Windows 用户与 SYSTEM 两条 FullControl 规则。普通 PowerShell 无法取得所有权时，应由电脑主人在“以管理员身份运行”的 PowerShell 中执行同一命令，不得改成更宽的 Users/Everyone 权限，也不得对项目根目录递归执行。修复后先重新运行状态与安装流程；成功前公网入口应保持关闭。

## 手机图片选择补丁维护窗口

运行中的 DSH 只做只读预检：

```powershell
.\scripts\Invoke-DshMobileImagePickerPatch.ps1 -Action Check
```

只有电脑主人确认开发任务可暂停后，才关闭承载 `pnpm dsh web` 的终端，再运行 `-Action Apply`。脚本要求 DSH 精确提交、三个目标文件无既有改动且 3080 没有监听，否则失败关闭；它只修改版本固定的三个 DSH 文件，不启动或停止 DSH。DSH 在其他目录时显式传 `-DshRoot '绝对路径'`。Apply 后保持 DSH 停止，在 DSH 根目录依次运行：

```powershell
pnpm exec vitest run packages/client/ui-conversation/tests/input-bar.client.spec.tsx
pnpm run typecheck
pnpm run build:web
```

全部通过后再启动 DSH，并按 `MOBILE_ACCEPTANCE.md` 的 D3/D4 在 Android、iPhone 和 iPad 实测。验证失败时保持 DSH 停止，运行 `-Action Rollback`；脚本会做正向 patch check，不能用 `git reset` 或覆盖用户改动替代回滚。

## 故障定位

1. `dshReady=false`：只处理电脑端 DSH；不要把 3080 改成 LAN/公网监听。
2. `gatewayReady=false`：查看 `.tmp/ngrok-smoke/gateway.stderr.log`，不得把 relay token 打印出来。
3. `ngrokAgentAlive=false` 或 `tunnelPublished=false`：查看 ngrok 日志和账户限额；监督器会重试。
4. `shareReady=false`：运行 `Open-NgrokGatewayPage.ps1` 尝试唤起已安装任务；仍失败时检查监督器日志和分享页状态文件。不要改用 LAN 监听。
5. 本机全部 healthy，但国内手机不可达：属于手机运营商到 ngrok 海外边缘的链路问题，换受控国内入口或核实家庭公网直连，不要关闭认证或裸露 3080。
6. 安装报告既有 `.private` ACL 无法验证：停止重试，不要手工授予 Everyone/Users。按上节取得电脑主人对固定目录的明确批准后再运行定点恢复脚本。
7. 报告 ngrok Authenticode/publisher/version 验证失败：该文件不会被执行。核实来源后由电脑主人运行 `Setup-NgrokGateway.ps1 -InstallNgrok` 从固定官方包强制替换，不要通过关闭验签继续启动。
