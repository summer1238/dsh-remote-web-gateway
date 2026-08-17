# 浏览器兼容性清单

状态含义：`源码确认` 仅表示在固定 DSH 源码中核实；`自动化通过` 需要本网关测试；`实机通过` 必须由对应真实设备完成。

## 固定源码基线

- DSH commit：`47f943859bef60e4160492346772ded9b24f765a`
- DSH version：`0.1.0-rc.5`
- 核实日期：2026-08-14

| 能力 | 当前事实 | 状态 | 后续验证 |
|---|---|---|---|
| SPA 与静态资源 | 同 origin fallback 服务 `index.html`，插件 bundle 位于同一 server | 源码确认 | HTTP 透明代理与缓存策略 |
| HTTP API | `/api` POST，body 可达约 160 MiB；DSH 整体缓冲，网关不得二次缓冲 | 源码确认 | 大 JSON/multipart 流与错误中断 |
| 实时事件 | `/api/events.mux`、`/api/events.host` 两条下行 WebSocket，断线自动重连 | 源码确认 | 101、帧、断线与重连 |
| 插件热更新事件 | 开发态客户端通过 `GET /plugins/events` 建立 EventSource/SSE 长连接；首帧、后续帧、查询透明、`Last-Event-ID` 和日志脱敏已由网关流式测试覆盖；真实 3080 经回环核心返回 200 `text/event-stream` 并收到首帧 | 源码确认；网关自动化与真实组合通过 | 手机端插件 rebuild 与后台恢复 |
| 图片上传 | 内置 InputBar 只接收剪贴板文件和整页拖放，没有原生文件选择入口；File 经 `arrayBuffer()` 和 base64 进入 DSH。默认支持 PNG/JPEG/WebP/GIF，单张 5 MiB、每条 20 张、合计 100 MiB、单图 4000 万像素 | 源码确认；手机相册入口缺口已确认 | 隔离验证最小 `<input type=file multiple>` 补丁后做 Android/iOS 相册与相机实测 |
| Session 导出 | UI 先 HEAD `/api/session.export`，再创建同源 `<a download>` 下载 `dsh-session-*.zip`；网关保持 Content-Disposition 与流式响应 | 源码确认；网关自动化通过 | 真实手机下载管理器、取消和移动下载目录 |
| Workspace 选择 | 回环 Windows 默认选择宿主原生窗口；overlay 已让真实 DSH 渲染官方应用内目录对话框 | 桌面浏览器自动化通过；目录读取受 Codex 沙箱限制 | 在普通 DSH 进程和手机浏览器验证列举/选择/新建 |
| 打开宿主路径 | Windows `host.openPath` 最终在电脑执行 PowerShell `Invoke-Item`；远程通过认证网关后协议可达，但窗口/文件在电脑打开，不会传到手机 | 源码确认，体验待测 | 手机触发后核对电脑端动作与远程提示 |
| 设置与凭据 | DSH 将读取/修改接口固定为回环权威 | 源码确认 | 通过网关规范化后完整回归；不得记录值 |
| 响应式布局 | 部分面板含 560/680/720/760px media query；真实 3080 UI 在 390×844、844×390 模拟视口均无根页面横向滚动，侧栏可展开/收起，核心输入/模式/模型控件存在；真实手机/平板已反馈文字或选项显示不全及控件堆叠 | 本机 Chromium 视口自动化通过；真实窄屏体验失败项已确认 | 补录设备/截图；优先用版本固定客户端兼容插件处理，缺少稳定钩子时再评估最小 DSH 补丁 |
| 安全上下文 | 公网必须 HTTPS，WebSocket 自动从 https 解析为 wss | 源码确认 | 浏览器 `isSecureContext`、混合内容检查 |
| OAuth 身份入口 | 电脑主人首次运行时可直接回车选择 GitHub + username，脚本通过 GitHub 官方公开 API 核对并保存不可变 provider user ID；手机只登录该获准账号，不配置 ngrok。选择、确认与拒绝路径已用隔离脚本验证。ngrok 免费版的新浏览器可能先显示一次性 `ERR_NGROK_6024`；微信内置浏览器实测在 GitHub 之前到达该提示，继续后访问成功 | 自动化通过；Android 已有登录实机证据；微信内置浏览器首次入口实测通过 | 未授权账号 403、48 小时绝对期限和设备撤销仍需真实设备验证 |
| 其他浏览器传输 | 固定源码未发现 WebTransport、WebRTC、XHR、sendBeacon 或 Service Worker；浏览器通信面为 Fetch/HTTP、两条 WebSocket 和插件 HMR EventSource/SSE | 源码扫描确认 | DSH 版本升级后重新扫描 |
| 本地状态 | 多个 UI 偏好和当前 session 使用 `localStorage` | 源码确认 | Safari 隐私模式、存储清理和多标签页 |
| 剪贴板 | 优先使用安全上下文的 `navigator.clipboard.writeText`；缺失时降级到 `execCommand('copy')`，异步权限拒绝返回失败 | 源码确认 | Android/iOS 授权、用户手势和权限拒绝提示 |

## 实机矩阵

| 平台 | 浏览器 | 视口/设备 | 状态 |
|---|---|---|---|
| Windows | Codex in-app Chromium | desktop | 根页面、插件加载、首次使用流程、browse picker 已通过 |
| Windows | Codex in-app Chromium | 1265×720、390×844 | 统一本机设置/状态/扫码页渲染通过；移动视口无横向溢出，会话设置、二维码、复制按钮、Authtoken 图示及管理卡片可见，三条 PowerShell 命令在 269px 内容宽度正确换行并保留反斜杠。该页不是 DSH UI 实机证据 |
| Windows | Codex in-app Chromium | 390×844、844×390 模拟手机视口 | 真实 3080 UI 渲染和侧栏交互通过；仅证明响应式 DOM/布局，不等同手机内核或公网网关实测 |
| Android | 手机系统浏览器，普通国内移动网络 | 实机，5G | ngrok 地址曾到达 GitHub 授权页；授权回跳 `ERR_NGROK_5504`，之后端点间歇不可达。电脑端同期正常，尚未进入 DSH UI，不计功能通过 |
| Android | 手机系统浏览器，海外移动网络 | 实机 | 2026-08-14 用户确认 GitHub OAuth 成功并可访问 DSH UI；设备型号、浏览器版本及业务功能逐项结果未采集，因此仅记认证与根页面实机通过 |
| 平台待补录 | 手机/平板浏览器 | 两台已授权手机及一台朋友协助测试的平板 | 测试结束时电脑主人确认手机、平板操作功能均正常，现存问题为体验而非功能阻断；较早的一次 `/api/session.history` 503 在最终反馈中未再报告。具体覆盖项、设备型号、系统、浏览器、网络与截图仍待补录，图片选择补丁也尚未应用，因此暂不计完整通过 |
| 平台待补录 | 微信内置浏览器 | 手机扫码 | 2026-08-17 全新安装演练中，在 GitHub OAuth 之前显示 ngrok 免费版 `ERR_NGROK_6024 / Forbidden`；按免费版首次访问提示继续后用户确认访问正常。设备、微信版本和是否转系统浏览器待补录，因此只证明该次入口可恢复 |
| Android | Chrome current | phone portrait/landscape | 待人工测试 |
| iOS | Safari current | iPhone portrait/landscape | 待人工测试 |
| iPadOS | Safari current | tablet portrait/landscape | 待人工测试 |

每次测试记录页面加载、登录恢复、Workspace/Session、模型与 effort、消息流、停止、工具授权、设置、插件列表、上传、下载、断线重连、前后台切换、软键盘和原生窗口类动作。发现问题先记录复现和证据，再选择网关适配、官方 Web 模式或最小独立补丁。

逐项操作和通过门禁见 [`MOBILE_ACCEPTANCE.md`](MOBILE_ACCEPTANCE.md)。

## 当前移动布局观察

- 2026-08-14：对用户正在运行的 `127.0.0.1:3080` 仅做只读页面加载与可逆侧栏交互；未创建会话、未发送消息、未改设置或工作区，测试后恢复默认视口并关闭测试标签。
- 390×844 竖屏和 844×390 横屏均满足 `documentElement.scrollWidth === clientWidth`、`scrollHeight === clientHeight`；核心页面没有整体横向/纵向溢出。
- 竖屏下响应式侧栏从固定图标栏打开后，会话树、搜索、添加工作区和设置仍在可访问树中，收起操作成功。
- 部分可见按钮高度为 28px，发送按钮约 34×34px，低于常见 44px 移动触控建议值；需在 Android/iOS 真实触摸上判断是否造成误触，再决定最小 CSS 兼容补丁。
- 未主动打开的详情区仍出现在可访问树中，其关闭按钮布局在视口右侧约 21px 之外；当前根页面无横向滚动，需在真实消息工具详情打开状态复核是否属于正常 off-canvas 实现或可达性缺陷。
- 手机图片粘贴依赖浏览器把剪贴板项目暴露为 `File`，而移动端没有可靠拖放手势；当前 UI 又没有文件选择控件，因此相册/相机并非“待验证可能可用”，而是源码层已确认缺少可操作入口。修复应复用现有 intake/限额/错误提示，不删除图片能力或绕过 Host 校验。
- 真实窄屏反馈与源码一致：`AppFrame` 仅负责在 1024px 以下把侧栏折叠为 56px rail；InputBar 工具行仍保持单行 flex，设置面板仍保留 188px 左侧导航，模型/effort 触发器与相邻控件共同竞争宽度。网关透明代理不应承担 DOM/CSS 改写；DSH 官方客户端插件可注入自有样式并由 overlay 加载，但 CSS Module 私有类不可作为稳定跨版本选择器。
- 第一版移动 UI 门禁已收敛为“功能阻断优先”：只有控件不可见/不可点、软键盘遮挡或流程无法完成才在本版实现兼容插件或版本固定最小补丁；不影响操作完成的拥挤和视觉密度先保留实机证据并进入后续体验版本。当前朋友反馈平板总体操作正常，但仍需逐项和设备信息证明是否存在阻断项。
- 测试结束后的最终反馈同时覆盖手机和平板，明确当前没有 UI 功能阻断；该结论支持不在第一版做宽泛 CSS 覆盖，但不能替代型号/系统/浏览器和 A–E 分项证据，也不能把未应用的图片选择功能算作通过。
- `/api/session.history` HTTP 503 不是固定 DSH unary handler 的正常业务错误形式：普通 history 异常会返回 HTTP 200 + RPC `internal`，网关上游连接错误固定返回 502。现有脱敏日志证明失败请求到达核心网关但未记录 502。新构建已为所有 `/api` 响应记录去查询字符串的 path 和上游 status，并用假 503 证明不记录 query、请求体或响应体；朋友测试结束后受控重载网关即可在下次复现时区分 DSH 503 与下游 ngrok/网络 503。仍需同时记录分钟时间、立即重试结果和电脑端同 Session 对照。
