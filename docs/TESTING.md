# 测试与验证

## 本地自动化

所有测试使用回环假服务、临时 RSA 密钥和假身份，不读取真实 DSH home、Cookie、API key 或 Tunnel token。

```powershell
pnpm run typecheck
pnpm run test
pnpm run build
pnpm audit --prod
```

当前覆盖：

- 配置拒绝非回环 DSH、非 HTTPS public origin、错误团队域、空身份白名单和端口冲突。
- Cloudflare Access RS256 签名、issuer、audience、类型、邮箱和时间 claims。
- 可信中继随机 token 的格式、精确 Bearer 语法、常量时间校验与上游清理。
- HTTP Host/Origin/Fetch Metadata、缺失认证、跨站请求和错误 Host。
- Access/转发身份头与 Cookie 清理，DSH Cookie 保留，日志 query/secret 清除。
- 2 MiB 上传与下载流、Content-Disposition、API no-store 与上游不可达 502。
- `/api` 上游响应仅记录方法、去查询字符串的 path 和 status；假 `/api/session.history` 503 证明 query、请求体和响应体不进入日志，可用于区分 DSH 返回状态与网关之后生成的错误。
- WebSocket 同源认证、Host/Origin 规范化、帧传输和跨站 upgrade 拒绝。
- `/plugins/events` EventSource/SSE 首帧即时转发、后续帧、`Last-Event-ID`、查询透明与日志脱敏。
- 独立回环 liveness 端口和进程关闭。
- Direct Edge 强制客户端证书、无证书 TLS 拒绝、HTTP/WSS 全链路和 relay header 覆盖/清理。
- 分享状态对缺失、失效和已发布隧道的脱敏建模，不暴露假身份值或 relay token。
- 统一回环页面的 Host/rebinding、方法、CSP、安全响应头、状态 API、本地 QR SVG 和 Authtoken 图示资源；页面及 `waiting-dsh` 状态明确提示 `pnpm dsh web` 前台终端可最小化但不能关闭、按 `Ctrl+C` 或随 IDE 一起退出。
- 统一页面明确展示重新打开/启动、状态、更换允许身份、停止与完全卸载命令，并声明这些命令不停止、重启或修改 DSH；身份重配命令和生效说明由页面断言固定，命令中的 Windows 反斜杠按可复制文本正确呈现。
- 分享端口冲突时的顺序回退；二维码渲染器收到的值严格等于当前已发布 HTTPS origin，未就绪时不生成二维码。
- 会话策略输入 1–168 小时、最长值不小于无操作值、原子请求文件不含身份或秘密、已存在/并发请求不可覆盖。
- 分享页会话 POST 的精确 Host/Origin、Fetch Metadata、JSON、随机 CSRF token、请求体上限和确认交互。
- 隔离 Windows 监督器消费 12h/72h 请求后原子更新配置、以新值重启入口、删除请求且不启动/停止 DSH；生命周期日志不含假身份或秘密。
- Windows 首次运行在假 ngrok 配置失败时安装前失败关闭；成功路径只使用假回环 DSH 响应，完成首次安装；误重复安装被拒绝，显式重配会先停止旧入口。
- Windows 首次运行在缺少运行依赖时默认失败关闭且不会注册任务；只有显式授权才调用指定 pnpm 执行 `install --frozen-lockfile`，安装后重新核验三项生产依赖再继续。测试使用临时假 pnpm，不访问包注册表；`-PnpmExecutable` 路径避免 PATH/Corepack 解析歧义。
- 全新安装演练只读预检在临时项目中只列举固定项目/LocalAppData 目标，假私有配置和假 ngrok token 文件由 `Get-Content` 拦截且内容前后不变；回环 3080、精确 ACL和任务库存时才允许进入审批，假 `0.0.0.0:3080` 会保持拒绝。真实受限上下文的试跑因 TCP CIM 与 `.private` 无法核实而正确返回 `readyForMaintenanceApproval=false`，没有修改当前服务。
- GitHub 用户名解析器只请求固定官方公开用户 API 和固定 API 版本，严格要求返回 login 匹配且 ID 为正整数；错账号、非法 ID、非法用户名均失败。完整交互测试使用空输入覆盖 GitHub + username 两项安全默认值，证明拒绝账号确认时不安装，输入数字 `1` 确认后只把匹配的单一数字 ID 交给私有安装流程。
- ngrok 工具安装器只请求固定官方 HTTPS origin；假错误签名者在写入工具目录前被拒绝，正确 `ngrok, Inc.`/v3 候选可安装，已验证版本会复用且不重复下载；Setup 的 `-InstallNgrok` 调用路径已覆盖。
- Setup 与实际入口启动都会在执行 ngrok 或探测 DSH 前调用独立运行时验签；不可信既有文件失败关闭，显式安装路径才使用 `-Force` 替换，测试断言拒绝路径没有发起 DSH 健康请求。
- 实际安装脚本在隔离目录构造当前用户 `Interactive`/`Limited` 计划任务、关闭 ACL 继承并仅生成两条 Allow/FullControl 规则；任务宿主固定为 Windows `System32\WindowsPowerShell\v1.0\powershell.exe`，命令行只引用私有配置路径，不含假身份值。
- 停止脚本先写监督器退出请求并等待状态撤销，再清理假运行态；卸载删除私有配置和待处理会话请求，重复执行成功，`-WhatIf` 不产生副作用。
- ACL 恢复脚本在临时项目中只处理固定 `.private`，将其恢复为关闭继承的当前用户与 SYSTEM 两条 FullControl 规则；连续执行两次仍保留假配置文件内容并通过独立 .NET ACL 验证。
- 进程身份辅助逻辑同时接受旧版无时区标记 UTC 和新版带 `Z` UTC，仍拒绝错误进程名及一小时前的陈旧时间；真实 PowerShell 7 对 Windows PowerShell 生成状态的 8 小时误判已消除。
- 监督器日志达到配置门限时轮换为 `.1`；隔离生命周期测试预置 5000 字节日志并以 4096 字节门限确认旧日志完整轮换、当前日志继续记录。

当前结果：12 个测试文件、79 项测试、严格类型检查和生产构建通过（2026-08-17）；新增数字菜单、默认身份选择、API 上游状态脱敏诊断、缺失依赖锁文件安装门禁和全新安装只读预检后再次完整通过。PowerShell 16 个脚本解析和敏感信息扫描通过；`pnpm audit --prod` 在线审计报告 0 个已知漏洞。当前真实 `.tools/ngrok/ngrok.exe` 的 Authenticode 状态为 `Valid`，发布者为 `ngrok, Inc.`，运行时复验结果为 trusted v3.39.11；`-Force -WhatIf` 验证替换路径不会下载或写文件。

PowerShell 生命周期脚本额外完成了解析器检查、错误 provider/身份组合、错误会话时长、`-WhatIf` 无副作用和在线状态检查。两次真实故障注入中强制终止网关后，登录任务监督器分别在 16 秒和 22 秒内恢复相同公网 URL，DSH PID 未变化；恢复后的 OAuth 空闲/最长会话为 8h/24h。运行 policy ACL 只含当前用户和 SYSTEM 两条显式 FullControl 规则，状态文件不保存精确账号标识。

DSH 手机图片选择补丁维护脚本完成以下验证：真实源码提交与正向 patch check 匹配；3080 监听期间 Apply 门禁拒绝；一次性本地克隆中执行 `not-applied → applied → not-applied`，应用和回滚后的双向 patch check 通过，最终工作树干净并删除临时克隆。Git 路径现基于当前 `USERPROFILE` 的可选 bundled runtime 并回退 `PATH`，脚本不再含固定 Windows 用户名；更新后真实只读 Check 仍报告 `not-applied`、`dshRunning=true`、`safeToApply=false`。真实 DSH 三个目标文件保持未修改。

真实 3080 `/plugins/events` 通过当前 trusted-relay 回环核心做只读组合验证：HTTP 200、`Content-Type: text/event-stream`、安全响应头存在且首帧在超时前到达。测试只输出布尔/元数据，不输出 relay 凭据或 SSE 事件内容。

2026-08-17 真实 `.private` 在电脑主人明确授权后完成定点恢复：ACL 关闭继承且只含当前交互式 Windows 用户与 SYSTEM 两条 FullControl，配置内容仍通过 provider、单身份选择器和会话字段检查。真实登录任务随后以该交互式用户、`Interactive`/`Limited` 注册，命令行不含邮箱/provider user ID、authtoken、relay token 或 client secret；清理陈旧运行态后本机分享页在 8790 健康。DSH/3080 当时未运行，因此未发布公网隧道，这不能冒充完整在线恢复证据。

电脑主人随后运行 `pnpm dsh web`。加载最新脚本的真实网关任务受控重启后达到 `healthy/productReady`；DSH PID/启动时间未变化、受管非回环监听为 0、旧 relay 前缀不在新 policy 中。匿名公网 TLS 请求返回 302 并精确跳向 `idp.ngrok.com`，没有直接返回 DSH；本机状态 API 与运行时 origin 一致，真实二维码 SVG 返回 200 且无脚本。

针对真实“关闭项目终端后 3080 消失”的反馈，分享页和 `waiting-dsh` 文案加入 DSH 前台终端常驻说明。两项针对性测试 11/11 通过；加入 GitHub 用户名安全解析与确认测试后，完整 `pnpm run check` 再次通过 12 个测试文件、76 项测试、类型检查和生产构建。仅网关受控重载后，真实 8790 页面含新提示、DSH PID/启动时间未变、`productReady=true`；匿名公网请求仍返回 302 到 `idp.ngrok.com`，受管监听均为回环地址。敏感模式扫描未发现真实邮箱、Bearer 凭据或 Authtoken 写入受检源码和文档目录。

2026-08-17 最新构建在手机/平板测试结束后再次受控重载：DSH 的 3080 owning PID 前后不变且监听始终为 IPv4 回环，受管监听 4 个、非回环 0；不同权限 PowerShell 查询同一 PID 的 StartTime 出现已知 8 小时时区表示差异，因此本轮不把原始时间字符串相等作为证据。恢复后 `healthy/productReady/shareReady=true`，真实 8790 页面包含新增打开/恢复、身份重配命令和生效说明，二维码返回安全 SVG。匿名公网 200 响应来自 ngrok server，正文哈希不等于 DSH 且不含 DSH boot/API；运行 policy 仍有 OAuth、精确身份 deny 和 relay header。使用只在内存中读取且从未输出的本轮 relay 值访问回环核心，得到 200 且响应哈希等于 3080 根页面，证明新版核心仍透明代理当前 DSH。

## 真实 DSH 组合测试

使用单独临时 `DSH_HOME` 和非默认端口启动 `dsh web`，加载 `deploy/dsh/remote-web.overlay.yml`。至少验证根 HTML、`/plugins/*`、`/plugins/events` SSE、一个 `/api` unary、两条 WebSocket、目录浏览 surface 和静态资源；不得读取或修改用户默认 profile/session。

## 浏览器自动化与实机

桌面 Chromium 自动化检查多视口、软键盘近似、上传、下载、断线和响应式布局。Android/iOS/iPadOS 的浏览器内核、文件选择器、后台冻结和安全上下文必须由真实设备补充，结果写入 `docs/COMPATIBILITY.md`；没有实机证据时只能声明自动化通过，不能声明移动端验收完成。

在正式域名或公网 IP 就绪前，使用 `scripts/Start-NgrokSmoke.ps1` 建立 OAuth 保护的临时 HTTPS origin；不得为了冒烟绕过认证或直接映射 3080。操作步骤见 `docs/DEPLOYMENT_NGROK_SMOKE.md`。

统一本机页面已在 Codex in-app Chromium 的 1265×720 桌面视口和 390×844 移动视口做渲染检查。移动视口记录为 `clientWidth=375`、`scrollWidth=375`，无页面横向溢出；会话设置卡片、303×46 输入框、44px 保存按钮、二维码、复制按钮、303px 宽 Authtoken 引导图及 347px 宽管理卡片均可见。新增常驻终端提示部署后再次以 390×844 检查，303px 宽步骤卡完整可见，`clientWidth=scrollWidth=375` 且页面为 ready；检查后恢复默认视口。三条 PowerShell 命令文本保留反斜杠，并在 269px 内容宽度内换行而不溢出。该证据只覆盖本机引导页，不代替 DSH 的 Android/iOS/iPadOS 实机验收。

2026-08-17 全新安装演练中，普通手机浏览器仍持有既有 ngrok OAuth 会话时可直接进入 DSH；微信内置浏览器作为独立 Cookie 容器，在 GitHub OAuth 之前显示免费版 `ERR_NGROK_6024 / Forbidden`，继续该一次性提示后用户确认访问正常。该结果证明 6024 不是身份拒绝，也说明普通浏览器不重复登录可由有效 ngrok session 解释；设备与微信版本尚未补录，不能扩大为所有 WebView 均兼容。

同次等价新电脑演练先把仅网关任务、私有配置、运行态、用户 ngrok 配置、项目 ngrok、依赖和构建移入两处可恢复备份，未删除或重启 DSH。普通用户流程随后完成官方签名 ngrok 安装、用户级 Authtoken、精确锁文件依赖、生产构建、GitHub username 到不可变 ID 的确认、Limited 登录任务及后台启动；初次页面打开时 `productReady=false`，监督器随后自动达到健康就绪。电脑主人将会话设置改为 24h/48h 后，本机状态接口确认两值已生效，手机最终进入 DSH 并完成正常操作。Authtoken 曾因提示理解错误出现在本机命令提示和反馈中，电脑主人立即重置；Setup 和文档现固定隐藏输入命令及“先运行第一行、再粘贴”的防错说明。完整停止/卸载/备份恢复仍待后续演练。

引导页说明文字移除桌面端 760px 人为宽度限制。独立临时回环实例在 1280px 浏览器中实测说明元素宽 1120px、高度等于单行行高、计算样式为 `white-space: nowrap`，页面 `scrollWidth === clientWidth`；测试实例随后停止，真实 8790、网关和 DSH 未重载。窄窗口保留 960px 以下自动换行，防止电脑浏览器缩窄时溢出。
