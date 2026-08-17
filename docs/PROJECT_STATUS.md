# 项目状态

## 当前阶段

- 阶段：Phase 3 / ngrok 第一版产品化与移动端完整功能验收
- 状态：核心功能、等价新电脑真人首次安装和真实手机/平板广义操作已跑通，现进入第一版发布候选收尾；当前真实入口为 `productReady=true`，完整卸载/备份恢复、移动设备明细与图片选择维护窗口仍待完成
- 最后更新：2026-08-17

## 已确认事实

- 目标目录初始为空且没有 Git 元数据；本项目从独立安全网关开始，不沿用旧手机 App 的受限功能架构。
- DSH 源码固定核实版本为 `47f943859bef60e4160492346772ded9b24f765a`（`0.1.0-rc.5`），路径为 `D:\dev\deepseek-harness`。
- 官方 `dsh web` 默认绑定 `127.0.0.1:3080`；Web server 明确不提供 TLS、认证或来源策略，并建议部署反向代理。
- 浏览器上行使用 `/api` HTTP POST，下行使用 `/api/events.mux` 与 `/api/events.host` 两条 WebSocket；开发态插件热更新另使用 `/plugins/events` EventSource/SSE。静态资源和插件 bundle 由同一 Web server 提供；固定源码未发现 WebTransport、WebRTC、XHR、sendBeacon 或 Service Worker 通道。
- DSH `/api` 信任栅栏校验 Host、Origin 和 Fetch Metadata；配置、凭据、原生窗口等方法额外固定为回环权威。
- 目录选择器在回环绑定的 Windows/macOS 图形会话会选择宿主原生窗口；远程浏览器需要通过独立 overlay 固定为 browse 后端，不能仅靠反向代理自动识别。
- 本机真实 DSH 仍仅监听 `127.0.0.1:3080`；本轮没有停止、重启或改写该开发实例。
- 家庭公网直连当前受虚拟默认路由、无全局 IPv6、UPnP 不可用和 Windows 入站默认阻止影响，不能在未确认运营商 NAT/路由器转发前作为快速手机入口。当前物理网卡为 `192.168.40.230`，H3C 路由器为 `192.168.40.1`；默认 IPv4 路由由 `NGNClient Adapter` 抢占，下一门禁是从 H3C 管理页核对 WAN IPv4 是否为真实公网地址。

## 当前决策

- 第一版固定使用 ngrok HTTPS/OAuth + 回环核心，优先完成自动化首次运行、二维码分享和真实移动端验收，不在第一版连接 Cloudflare 或购买域名。
- Cloudflare Named Tunnel + Access 保留为第一版之后的正式路线；迁移时保留本机 JWT 二次验签、身份白名单、透明代理和二维码引导体验。
- 网关与 DSH 均只监听 `127.0.0.1`；网关只允许 `http://127.0.0.1:<port>` 类型上游。
- 所有经过认证的 DSH 路径透明放行，不设业务功能白名单。
- 对进入 DSH 的 Host/Origin 做统一回环同源规范化，以满足官方信任栅栏；规范化前先执行公网 Host、Origin、Fetch Metadata 和 JWT 校验。
- 当前个人试运行入口使用 ngrok 托管 HTTPS/OAuth、精确 GitHub provider user ID、随机机器凭据和回环核心；正式生产身份仍计划迁移到自建 OAuth、Cloudflare Access 或 Direct IP mTLS。
- Windows 登录任务只监督 ngrok 与网关，不启动、停止或修改 DSH；DSH 继续由电脑端原有开发流程管理。
- 电脑主人使用自己的 ngrok 账号和 Authtoken；手机用户不注册 ngrok，只使用被精确授权的 GitHub/Microsoft 身份。项目不得打包共享 token。
- 第一版新增分享页必须只监听独立回环端口；二维码在本机生成且只包含当前 HTTPS URL，不包含任何凭据。
- 设置引导、自检状态、二维码、分享和有界 OAuth 会话策略使用同一个本机页面；除受严格同源与 CSRF 保护的会话策略提交外，页面保持只读。分享页优先使用 8790 并在占用时顺序选择后续空闲回环端口。核心网关与健康端口也自动选择可用回环端口，DSH 3080 保持固定。

## 已完成验证

- TypeScript 严格类型检查与生产构建通过。
- 12 个测试文件、79 个测试通过，覆盖假 JWKS/JWT、可信中继、HTTP、WebSocket、EventSource/SSE、跨站拒绝、身份头清理、2 MiB 上传下载、502、API 上游状态脱敏诊断、健康端口、Direct Edge mTLS，以及分享状态脱敏、Host/rebinding 防护、本地二维码、Authtoken 图示、端口冲突回退、会话设置 CSRF/范围/并发、隔离监督器应用、缺失依赖拒绝与显式锁文件安装、全新安装只读清单、GitHub 用户名到精确数字 ID 的确认式解析、官方 ngrok 工具安装与运行时复验、Windows 首次运行/安装/停止/卸载生命周期、定点 ACL 恢复和跨 PowerShell 进程身份兼容。
- `pnpm audit --prod` 在线审计报告 0 个已知漏洞（2026-08-17）。
- 独立 `DSH_HOME`、独立 3090 端口的真实 DSH built CLI 成功加载根页面、客户端插件、首次使用流程和 browse 目录选择对话框；未选择工作区、创建会话或发送消息。
- 测试结束后 3090 实例已关闭；原有 3080 进程保持独立且未被修改。
- Direct Edge、客户端 CA/mTLS、证书热加载和可信中继机器凭据已实现；类型检查、50 项测试和生产构建于 2026-08-14 再次通过。
- 官方 ngrok 3.39.11 Windows 二进制已安装到忽略目录并验证 Authenticode 发布者为 ngrok, Inc.；OAuth 冒烟启停脚本已完成语法和未授权失败路径验证。
- 对真实 3080 UI 完成 390×844 竖屏、844×390 横屏的只读浏览器检查：核心控件和响应式侧栏可达，根页面无整体滚动溢出；28–34px 触控目标和屏外详情按钮已列为实机复核项。
- ngrok authtoken 已由用户在本机安全配置；GitHub OAuth 精确单账号端点已成功启动，公网未登录请求实测返回 `302` 到 `idp.ngrok.com`，DSH 与核心网关仍只监听回环地址。
- 一台普通国内移动网络 Android 手机曾到达 GitHub 授权页，但授权回跳出现 `ERR_NGROK_5504`，随后 `ngrok-free.dev` 间歇不可达；同期电脑端隧道、网关和 OAuth 跳转持续正常。这证明该运营商到 ngrok 边缘的链路不够稳定，尚未进入 DSH UI，不能记为移动端功能通过。
- 一台具备海外移动网络的 Android 手机已由用户完成 GitHub OAuth 并进入 DSH UI；当前仅证明认证、HTTPS 和根页面实机可用，业务功能尚未逐项验收。
- 后续真实手机/平板测试已能加载电脑端当前对话，但切换到其他 Workspace/Session 时至少一次出现“轨迹历史加载失败：`transport failure for /api/session.history: HTTP 503 (internal)`”。脱敏核心网关日志确认两次 `POST /api/session.history` 已到达本机网关，且同期没有 `http_upstream_error`/502；固定 DSH 生产源码没有主动返回 503 的分支。当前证据只能把范围缩小到 DSH 响应承载或 ngrok 返回链路，尚不能归因或记为 Session 功能通过。
- 针对该 503 已在核心网关新增 `/api` 上游响应状态日志：只记录事件、HTTP 方法、去查询字符串的 path 和 status；DSH 返回 503 会明确产生 `http_upstream_response`/503，DSH 返回 200 而手机仍见 503 则可把问题定位到网关之后的 ngrok/网络链路。假上游测试证明查询参数、请求体和响应体均不进入日志。手机/平板测试结束后的受控重载已部署该诊断；若问题再次出现即可按发生时间定位，最终广义操作反馈未再报告该错误。
- 同轮实机反馈确认 DSH 桌面 UI 在窄屏上存在文字/选项显示不全和控件堆叠，虽未阻断主要操作但不满足正式移动体验。源码复核显示整体侧栏会在 1024px 以下收起，而 InputBar、模型/effort 和设置双栏等关键桌面组件缺少完整窄屏规则。优先路线是版本固定的独立 DSH 客户端兼容插件 + overlay；只有缺少稳定 DOM 钩子的组件才评估最小、可回滚的 DSH 响应式补丁，禁止在网关层脆弱改写 HTML/CSS。
- 移动 UI 范围现按 ADR-014 收敛：第一版只修控件不可见/不可点、键盘遮挡或流程无法完成的阻断项，插件必须依赖正式 slot、语义属性或版本固定 DOM 契约；非阻断视觉美化延后。图片选择仍是明确功能缺口，继续属于第一版维护窗口补丁，不随视觉美化延期。
- 两台此前已完成授权的移动浏览器再次访问时未重复显示登录页；这与每浏览器独立 ngrok OAuth session cookie 的设计一致，不等于二维码携带凭据或绕过认证。非授权账号 403、24 小时绝对会话期限和按设备撤销仍需专门实测；二维码继续只视为公开入口地址，不能视为安全秘密。
- 朋友最新转述平板端“操作功能均没有问题”，已作为真实设备广义可用性的正面反馈记录；由于尚缺平板型号、系统、浏览器、网络以及 Workspace/Session、停止、工具授权、设置/插件、上传下载、横竖屏和软键盘的逐项确认，也不清楚本轮是否复测了先前 503，因此仍不能把该平板记为正式完整通过。
- 本轮结束时电脑主人进一步确认手机、平板操作功能均正常，现存窄屏问题仅影响体验、不构成功能阻断。该证据已写入 ADR-014：第一版不做全面响应式重构，只由真实阻断复现触发兼容插件/最小补丁；设备元数据、A–E 逐项结果与图片选择仍是正式验收缺口。
- 登录自启任务曾安装并以当前用户 Limited 权限完成验证。两次真实故障注入终止网关后，监督器分别在 16 秒和 22 秒内恢复相同公网 URL、轮换 ngrok/网关进程与随机 relay 凭据，DSH PID 保持不变；新会话策略为空闲 8 小时、最长 24 小时。
- 运行状态文件已去除真实账号标识；含精确身份规则与随机 relay 凭据的 policy 文件 ACL 实测只授权当前用户和 SYSTEM，敏感标识扫描通过。
- DSH 图片源码确认仅提供剪贴板粘贴和整页文件拖放，没有原生 `<input type="file">` 选择入口；最小原生文件选择补丁已在隔离副本完成 67 项 InputBar 测试并保存为版本固定补丁，未改动运行中的 DSH。
- 图片补丁维护脚本的 Git 发现已移除固定用户路径，改为当前 `<USERPROFILE>` 中的可选 Codex bundled Git，再回退 `PATH` 中的 `git.exe`；补丁文档和运维手册现给出 Apply 后必须执行的 InputBar 测试、DSH typecheck、Web build 以及失败回滚顺序。当前真实只读 Check 仍为固定提交、`not-applied`、3080 运行中和 `safeToApply=false`，没有修改 DSH。
- 图片补丁维护脚本已实现精确提交检查、目标文件冲突拒绝、3080 运行中拒绝、应用后反向验证和回滚后正向验证；隔离克隆的完整应用/回滚状态转换通过并回到干净工作树。
- 开发态插件 HMR 的 `/plugins/events` EventSource/SSE 已加入显式自动化测试；真实 3080 经当前回环核心实测返回 200 `text/event-stream` 并即时收到首帧，未输出凭据或事件内容。
- 私有运行配置 ACL 已实测仅允许当前用户和 SYSTEM；登录任务命令行不含身份选择器或 secret，并以 Limited 权限运行。
- `Setup-NgrokGateway.ps1` 已实现统一预检、身份选择、构建、自启安装和启动结果流程；`Open-NgrokGatewayPage.ps1` 可重新打开实际回环地址。脚本不接受 Authtoken 参数，缺少配置时只引导电脑主人进入官方页面并在本机完成配置。GitHub 私密邮箱用户可选择推荐的 `username` 模式：独立解析器仅访问固定 `api.github.com/users/<username>`，使用固定 API 版本和公开响应，将账号名与正整数 ID 严格核对，显示匹配结果并要求电脑主人确认后才写入 ID；失败、账号不匹配或拒绝确认均不改变身份配置。
- Setup 现额外核验 `http-proxy-3`、`jose`、`qrcode` 三项运行依赖；缺失时默认失败关闭，仅在交互确认或非交互显式 `-InstallDependencies` 后执行 `pnpm install --frozen-lockfile`，安装后再次核验。`-PnpmExecutable`/`DSH_GATEWAY_PNPM_EXE` 可固定已安装的 pnpm 路径，避免 PATH/Corepack 解析歧义；临时假项目已验证拒绝路径不安装、不注册，授权路径只接受锁文件安装并继续首次设置。
- 新增 `Get-CleanInstallRehearsalReadiness.ps1`：只读列出未来真人重装演练的计划任务、`.private`、两类固定运行目录、ngrok 工具、依赖/构建和用户 ngrok 配置绝对目标，并核对 3080 回环、ACL 和安全根；不读取配置内容、不写基线、不执行停止/备份/移动。临时项目证明内容不泄露且非回环失败关闭；真实受限上下文因 TCP CIM 与 `.private` 无法核实而返回不可审批，DSH HTTP 和固定路径范围仍正常。
- 面向普通用户的文档入口已分层：README 提供五分钟开始，`USER_GUIDE.md` 解释准备、首次设置、扫码、日常操作和边界，`TROUBLESHOOTING.md` 覆盖 DSH 终端退出、Node/pnpm、ngrok token/签名、5504/403、二维码、会话、503、窄屏和 ACL。专家部署细节继续保留在 ngrok 部署与运维文档。
- 全新安装后的微信扫码实测首次在 GitHub OAuth 之前遇到 ngrok 免费版 `ERR_NGROK_6024 / Forbidden`，继续一次性安全提示后访问正常。普通用户指南、故障排查和兼容性清单已明确：这不是 GitHub 身份拒绝；内置浏览器无继续按钮时转系统浏览器，不得以关闭 OAuth 或公开 3080 绕过。
- 新增 `V1_COMPLETION_AUDIT.md`，把透明代理、安全、普通用户安装、生命周期、Android/iPhone/iPad、图片选择、工程验证和文档逐项映射为“已证明/部分证明/未完成”。等价新电脑首次安装的核心路径已经真人通过；完整卸载/恢复、固定平台实机记录、图片补丁和若干移动步骤证据仍未完成，测试全绿不能替代这些门禁。
- 普通用户的首次身份选择已增加数字菜单和安全默认值：登录方式与 GitHub 身份模式直接回车（或输入 `1`）分别选择 GitHub 和 username，账号核对后输入 `1`/`yes` 才继续；GitHub email 高级路径明确警告私密邮箱可能无法匹配。隔离 Windows 生命周期测试覆盖默认选择、数字确认、拒绝确认和最终只传递不可变 provider user ID；该改动仅涉及未运行的 Setup 脚本与文档，没有重载当前 DSH、网关或 ngrok。
- 统一“设置、状态与手机分享”页已实现为独立回环服务：只读 GET/HEAD、严格 Host、CSP/no-store/X-Frame-Options/CORP、防 DNS rebinding、脱敏状态、本地 QR SVG、一键复制、故障提示和匿名化 Authtoken 图示。二维码渲染测试断言输入严格等于当前 HTTPS origin。
- 同一页面新增“日常管理与安全退出”区，展示状态、停止入口和完全卸载三条可直接复制的本机 PowerShell 命令，明确只管理网关/ngrok、不触碰 DSH。停止与卸载没有做成网页按钮，避免扩大本机状态变更控制面。
- “日常管理与安全退出”源码和新构建补齐重新打开/启动分享页与更换唯一允许身份两项命令；身份变更使用 `Setup-NgrokGateway.ps1 -ForceReconfigure`，必须回到本机 PowerShell 完成账号核对和确认，重建入口后生效。页面仍不提供身份、停止或卸载按钮，避免把高权限生命周期操作暴露为 Web 控制面。朋友测试期间曾刻意保持旧 8790 进程不重载；测试结束后的实际部署结果见下一条。
- 电脑主人在测试结束后明确授权受控重载。停止/恢复仅作用于网关、ngrok 和分享页，DSH 的 3080 owning PID 前后保持一致且始终监听 `127.0.0.1`；所有受管监听共 4 个、非回环为 0。重载后 `healthy/productReady/shareReady=true`，8790 已显示打开/恢复与 `-ForceReconfigure` 新说明，构建含 `http_upstream_response` 诊断，二维码 200 且无脚本。匿名公网请求得到 ngrok 服务器的 200 页面，但哈希不等于 DSH 且不含 DSH boot/API；受保护 policy 仍含 OAuth、精确身份 deny 和 relay 注入。本机使用未输出的 relay 凭据访问核心返回 200，响应体哈希与 3080 根页面一致。
- 重载验证期间不同受限/提升 PowerShell 对同一 DSH PID 的 `StartTime` 出现 8 小时时区表示差异，不能把字符串不等作为 DSH 重启证据；本轮以 owning PID 持续一致、3080 监听持续存在、命令范围不管理 DSH 和根页面连续可达作为证据。该诊断环境差异不影响监督器自身已经自动化覆盖的进程三元匹配。
- 同一页面新增“会话安全”：分别设置无操作超时和最长登录时长，接受 1–168 小时整数且要求最长时长不小于无操作时长。状态变更仅接受精确回环 Host/Origin、`Sec-Fetch-Site: same-origin`、JSON、小请求体和每进程随机 CSRF token；有确认提示，待处理请求不能被并发覆盖。
- 监督器以原子方式应用会话请求后受控重启 ngrok/核心入口并轮换 relay 凭据，不启动、停止或重启 DSH。隔离 Windows 生命周期测试已证明 12h/72h 更新生效、请求被消费、入口重启参数正确、DSH 未被管理且日志不含假身份或秘密。
- 新增完整隔离 PowerShell 生命周期测试：假 ngrok 配置失败时安装前失败关闭；首次安装成功；未显式授权的重复安装被拒绝；`-ForceReconfigure` 先停止旧入口再替换；实际安装脚本构造当前用户 Limited 计划任务、受保护的两条 FullControl ACL 且命令行不含身份；停止先发送监督器优雅退出请求；卸载删除私有配置与待处理会话请求、可重复执行且 `-WhatIf` 无副作用。所有身份、状态、ngrok 和 DSH 健康响应均为临时假数据，没有访问真实 3080、计划任务或账户。
- 安装脚本现在只在首次创建 `.private` 时设置 ACL；已有目录必须只读通过“关闭继承、当前用户和 SYSTEM 两条 Allow/FullControl”精确校验，否则失败关闭且不再原地重写。新增 `Repair-NgrokGatewayPrivateAcl.ps1` 只允许指向项目固定 `.private`，先重置 ACL、必要时取得所有权，再恢复上述两条规则并复核；临时项目实测连续运行两次均保留配置内容且 ACL 精确一致。
- Windows x64 ngrok 缺失路径已实现：交互 Setup 可询问安装，非交互使用 `-InstallNgrok`；安装器只访问官方文档给出的固定 Equinox HTTPS 包，强制 Authenticode `Valid`、发布者 `ngrok, Inc.` 和 v3 版本，验证后才原子写入。错误签名者、成功安装、已验证版本复用及 Setup 接线均有隔离测试；当前真实工具签名也只读核对为有效发布者。
- 新增 `Test-NgrokTool.ps1` 并接入 Setup 与每次入口启动：在执行 `config check`、探测 DSH 或启动隧道前重新确认 Authenticode 有效、签发者为 `ngrok, Inc.` 且版本为 v3。既有二进制不可信时 Setup 失败关闭，只有显式 `-InstallNgrok` 才从固定官方包强制替换；隔离测试证明不可信文件不会先被执行或触发 DSH 探测。本机现有 3.39.11 已只读复验为 trusted。
- 登录任务宿主不再依赖调用者的 `$PSHOME`，固定使用 Windows 自带 `System32\WindowsPowerShell\v1.0\powershell.exe`；隔离生命周期测试显式断言任务 Action 使用该路径，避免从 PowerShell 7 安装时注册到不存在的 `powershell.exe`。
- 进程启动时间改为带 `Z` 的固定 UTC 格式，并兼容读取旧版无时区标记状态；PID、进程名和启动时间仍做三重匹配，允许 1 秒以内的 Windows/PowerShell 时间精度差。真实 PowerShell 7 状态检查从错误 `degraded` 恢复为 `healthy/productReady`，旧状态下观测到的 8 小时时区误差已由自动化覆盖。
- 监督器日志达到 1 MiB 后自动轮换为单个 `.1` 备份；隔离监督器测试用 4 KiB 门限验证轮换与后续生命周期日志正常，避免 DSH 长期未启动时日志无界增长。
- 分享页在 1265×720 桌面视口和 390×844 移动视口完成浏览器渲染检查；移动视口 `clientWidth=375`、`scrollWidth=375`，会话设置卡片、303×46 输入框、44px 保存按钮、二维码、复制按钮、303px 宽引导图和 347px 宽管理卡片均可见。三条管理命令在 269px 内容宽度内正确换行且没有横向溢出。
- 真实使用中确认关闭承载 `pnpm dsh web` 的项目终端会结束 3080 服务。统一页面的第一步和 `waiting-dsh` 状态现明确要求使用独立 PowerShell/Windows Terminal、允许最小化但不得关闭或按 `Ctrl+C`，并提醒 IDE 内置终端可能随 IDE 退出；该文案由页面与状态单测固定并已部署到真实 8790 页面。受控网关重载前后 DSH PID 与启动时间完全不变，重载后 `productReady=true`、匿名公网请求仍为 302 到 `idp.ngrok.com`，受管监听仍全部位于回环地址。网关仍只等待 DSH，不接管其生命周期。
- 更新后的真实 8790 页面再次以 390×844 窄屏检查：浏览器可用宽度 375px，`clientWidth=scrollWidth=375`，新增常驻终端提示卡宽 303px、完整可见且页面仍显示 ready；检查后已恢复浏览器默认视口。
- 2026-08-17 较早只读真实预检曾显示 Windows、Node、DSH、ngrok 安装/配置和构建均正常，但核心网关、ngrok agent、发布隧道和分享页未运行，状态为 `degraded`；计划任务当时未注册（`autostartInstalled=false`），旧状态文件仍有已记录入口但没有对应存活进程。该轮没有重新发布公网入口，也没有停止或重启 DSH。
- 随后的真实自启安装在尝试处理既有 `.private` 安全描述符时因缺少 `SeSecurityPrivilege` 失败；安装保持失败关闭，未注册任务、未启动公网入口、未停止或重启 DSH。该目录随后对当前 Codex 进程不可读。为避免扩大文件系统权限变更，真实恢复脚本尚未执行，等待电脑主人明确批准只对该固定目录取得所有权并重置 DACL。
- 2026-08-17 最后一次只读状态复核为 `stopped`：DSH `127.0.0.1:3080` 当前也未响应，核心网关、ngrok agent、发布隧道、分享页和登录任务全部不存在或未运行。该检查没有启动或停止任何进程；恢复公网入口前除 ACL 授权外，还需电脑主人按原开发流程先启动 DSH。
- 电脑主人随后明确授权仅修复网关 `.private` 并启动网关。真实恢复确认目录内容仍是合法单身份配置，ACL 精确为关闭继承的当前交互式 Windows 用户与 SYSTEM 两条 FullControl；Limited 登录任务已注册在当前交互式用户，任务命令不含身份值。清理一次陈旧监督器状态后，分享页稳定运行于 `127.0.0.1:8790`。当前 Windows 会话仍没有 DSH 相关进程或 3080 监听，因此监督器只等待并且没有发布 ngrok 隧道；整个恢复过程没有启动、停止、重启或修改 DSH。
- 电脑主人重新在独立终端运行 `pnpm dsh web` 后，DSH 恢复为仅监听回环。受控重启网关任务以加载最新脚本后，`healthy=true`、`productReady=true`、DSH/核心网关/ngrok API/隧道/分享页全部通过；DSH PID 与启动时间前后完全不变，受管进程非回环监听数为 0。新 policy 保持在项目临时目录且已暴露 relay 前缀不存在；匿名公网 HTTPS 请求实测返回 302 到 `idp.ngrok.com`，未登录没有暴露 DSH 内容。本机状态 API 的 public origin 与运行时完全一致，`/qr.svg` 返回 200 安全 SVG 且不含脚本。

## 下一步

1. 新版 `/api` 上游状态诊断已在受控重载后生效；若 `session.history` 503 再现，按分钟记录并核对立即重试和电脑端同 Session，再用脱敏 status 判断 DSH 还是 ngrok/网络生成。继续补录手机/平板型号与 A–E 分项证据；入口地址只通过本机 8790 页面二维码交付。
2. 等价新电脑演练已完成“可恢复备份 → 清理仅网关状态 → 签名 ngrok/Authtoken/依赖/身份/任务 → 扫码进入 DSH”主路径；继续按 `CLEAN_INSTALL_REHEARSAL.md` 完成停止、完整卸载、重复卸载和备份恢复验收，期间仍不得停止或修改 DSH。
3. 选择不影响开发工作的维护窗口，将版本固定的手机图片选择补丁应用到 DSH，并分别验证 Android、iPhone 和 iPad 的文件/相册选择；运行中的 3080 不做热改动。
4. 分别用 iPhone Safari 和 iPad Safari 补齐触控、下载、剪贴板、后台冻结、横竖屏、软键盘与响应式布局证据；不能用一类设备替代另一类。
5. 第一版稳定后再重新核对并评估 Cloudflare Named Tunnel + Access；该项不是当前第一版完成门禁。

## 阻塞与风险

- 当前系统默认 Node.js 为 20.13.1，不满足 DSH/本网关基线；验证必须显式使用已提供的 Node.js 24.19.0 运行时。
- ngrok 免费开发端点依赖海外边缘；普通国内移动网络已出现 OAuth 超时与间歇不可达，不能把一次成功授权等同于稳定性验收。
- GitHub 私密邮箱不能用于 ngrok 托管 GitHub OAuth 的邮箱白名单；当前改用不可变的数字 provider user ID 做精确单账号授权，不要求公开邮箱。首次运行可从公开 GitHub 用户名查询 ID，但查询结果必须由电脑主人现场确认；真实账号标识只保留在本机忽略目录。
- 当前入口不得开放为任意互联网身份可登录；停止入口必须删除本轮随机机器凭据。ngrok 官方建议生产部署使用自建 OAuth 应用。
- 统一首次运行脚本、分享页、分层用户文档和隔离生命周期测试已存在，清理本机网关配置后的真人首次安装主路径也已完成；但停止、完整卸载和备份恢复尚未真人闭环，因此仍不能描述为“全部生命周期一键完成”。
- 真实 `.private` 的高影响定点 ACL 修复已在电脑主人明确授权后完成并复核；受限 Codex 子进程仍可能因沙箱令牌无法直接读取该目录，后续私有配置操作必须继续使用已批准的电脑主人权限上下文，不能因此放宽 ACL。
- ngrok 官方文档定义无操作超时和最长会话时长，但未公布这两个 duration 字段的数值硬上限。第一版页面的 168 小时（7 天）是本项目的保守安全上限，不是 ngrok 服务上限承诺；登录会话时长也不能保证移动网络、休眠或 WebSocket 永不掉线。
- ngrok 当前免费方案文档说明 tunnel 本身没有运行时长超时，但账户仍受月度流量、请求、连接、活跃身份和并发资源配额约束；这些可变限制须以官方 Limits 与账户 Usage 页面为准，不能据此承诺入口永久在线。
- Cloudflare Named Tunnel + Access 仅为后续路线；任何 AI 不得把创建真实 Cloudflare 资源或购买域名当作第一版默认下一步。
- 家庭宽带 WAN IPv4 尚未从 H3C 管理页核实；在确认公网地址、端口转发、HTTPS 和强身份认证前不得开放 Windows 入站端口。
- 真实手机和平板测试需要人工持有设备并完成登录；自动化桌面浏览器不能替代最终验收。
- 当前实机没有完成非授权 GitHub 账号 403、当前设备 `/ngrok/logout`、超过 24 小时强制重认证和 Dashboard 会话撤销验证；已授权设备保持登录是预期 session 行为，不能据此宣称鉴权被绕过。ngrok 官方 Traffic Identities 可在 Dashboard 查看并撤销该身份的全部 sessions，且标注所有计划可用；第一版不接入高权限 API token，真实撤销效果仍需在维护测试中确认。
- 隔离 DSH 的 browse 目录对话框已成功渲染，但 Codex 文件沙箱拒绝列举当前 `<USERPROFILE>`；这是当前测试环境权限，不是普通 DSH 运行环境的兼容性结论。
