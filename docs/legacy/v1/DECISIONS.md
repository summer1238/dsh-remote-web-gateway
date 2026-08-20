> **⚠️ V1 时代决策记录**：ADR 多为 V1 阶段记录；V2 的关键决策（单一自包含包、Quick Tunnel 仅传输、更新器规则、GitHub Device Flow 等）见 R04/R05/R06 报告。

# 决策记录

## ADR-001 透明代理而非新客户端

- 状态：Accepted
- 日期：2026-08-14
- 决策：代理当前 DSH Web origin 的全部 HTTP 与 upgrade 流量，不建立业务 RPC 白名单或新移动 UI。
- 原因：完整保留官方页面、插件和未来同 origin 通道，减少双端功能漂移。

## ADR-002 正式参考后端采用 Cloudflare Tunnel 与 Access

- 状态：Accepted as later production reference；第一版实施顺序由 ADR-011 取代，真实部署待人工批准
- 日期：2026-08-14
- 决策：后续正式参考部署使用 Cloudflare 的公网 HTTPS、Access 策略和 Named Tunnel；`cloudflared` 与本机网关都验证 Access 应用 JWT。第一版不创建真实 Cloudflare 资源。
- 备选比较：Tailscale 更适合仅限已入网设备的私网访问，但不能直接覆盖任意浏览器；自建 VPS + WireGuard + OIDC 能减少对单一 SaaS 的依赖，但服务器、证书、身份、升级和监控运维面明显更大。
- 原因：单一方案同时覆盖 HTTPS、浏览器身份、无入站端口、WebSocket 和移动设备登录，且保留本机二次验签的防御深度。

## ADR-003 认证后规范化为 DSH 回环同源

- 状态：Accepted
- 日期：2026-08-14
- 决策：网关先验证公开 Host/Origin/Fetch Metadata 和 JWT，再将上游 Host/Origin 改为 DSH 回环 origin。
- 原因：DSH 的高权限方法有意只接受回环权威；普通反向代理会导致部分功能 403。认证后的规范化把同一完整本地 UI 授予明确身份，不向未认证网络扩大能力。

## ADR-004 目录选择固定为浏览器后端

- 状态：Proposed，待真实 DSH 组合测试
- 日期：2026-08-14
- 决策：远程 Web profile 通过独立 overlay 替换自动目录选择器为 `directory-picker-browse` 的双面组合，不修改官方源码。
- 原因：官方自动选择依据 server bind；DSH 保持回环时 Windows 会选宿主原生对话框，远程浏览器无法看到。browse 后端保留目录选择能力并符合官方已存在的 Web 交互模式。

## ADR-005 Node.js 版本基线

- 状态：Accepted
- 日期：2026-08-14
- 决策：网关使用与当前 DSH 相同的 `^22.19 || >=24` 基线；本地验证固定使用 Node.js 24.19.0。
- 原因：复用运行时基线并避免系统 Node.js 20 产生不可代表生产的结果。

## ADR-006 使用维护中的 http-proxy-3

- 状态：Accepted
- 日期：2026-08-14
- 决策：HTTP/1.1 与 WebSocket 透明代理使用 `http-proxy-3`，不使用已长期停更的 `http-proxy@1.18.1`。
- 原因：该 TypeScript 重写保持兼容 API，同时修复旧实现的 WebSocket socket 泄漏和弃用 API；长连接资源清理是本网关的可靠性边界。

## ADR-007 无域名模式采用公网 IP 证书与设备 mTLS

- 状态：Accepted for implementation；真实公网部署待网络门禁与人工批准
- 日期：2026-08-14
- 决策：新增独立 Direct Edge 公网进程，以受信公网 IP 服务器证书提供 HTTPS，并要求每台获准设备出示由私有客户端 CA 签发的独立 clientAuth 证书。Direct Edge 只连接回环核心网关。
- 备选比较：HTTP Basic Auth 不满足本项目高权限身份边界；自研密码登录会扩大凭据存储、会话、重置和防爆破攻击面；Tailscale 需要手机 App；Cloudflare Access 需要自有 hostname。mTLS 在无域名、无手机 App 的约束下提供标准化强设备身份。
- 原因：当前 Let’s Encrypt 已支持短期公网 IP 证书，浏览器可以在导入客户端证书后直接使用 HTTPS；TLS 层拒绝未授权设备，不需要修改或裁剪 DSH UI。

## ADR-008 边缘与核心使用独立机器凭据

- 状态：Accepted
- 日期：2026-08-14
- 决策：Direct Edge 在通过 mTLS 和公开同源策略后覆盖私有 relay header；核心网关使用至少 256 bit 随机 token 做常量时间验证，并在上游前删除该头。
- 原因：核心网关仍只绑定回环，机器凭据防止同机非边缘请求绕过身份层。它不是最终用户共享密码，不能替代 mTLS，也不允许从公网直接发送。

## ADR-009 用 OAuth 保护的隧道完成蜂窝网络验证与个人试运行

- 状态：Accepted for supervised personal trial；正式生产身份仍待迁移
- 日期：2026-08-14
- 决策：在家庭公网直连条件和正式域名尚未就绪时，使用 ngrok 托管 HTTPS、Microsoft/GitHub OAuth 与精确身份规则创建单用户 origin。ngrok 只连接回环核心，并通过每次启动生成的机器凭据获得核心授权；Windows 登录任务负责监督进程恢复。
- 原因：用户明确要求手机使用蜂窝网络尽早验证真实 DSH UI。该方案不要求手机 App、购买域名、备案或路由器入站端口，同时保留最低必要的互联网身份边界，避免把高权限 DSH 裸露给公网。
- 退出条件：生产化时改为自建 OAuth 应用、Cloudflare Access、Direct IP mTLS 或受控 VPS 方案并完成相应运维门禁；停止入口时删除本轮机器凭据。

## ADR-010 登录自启只监督网关和隧道

- 状态：Accepted
- 日期：2026-08-14
- 决策：当前用户登录任务以 Limited 权限运行监督器，每 15 秒核对 DSH 可达性、网关健康、ngrok 进程、本地 agent API 和发布 URL；异常时只恢复网关和 ngrok，不管理 DSH。
- 原因：DSH 正在承载本机开发工作，自动猜测其启动命令或强制重启会破坏用户状态。将 DSH 保持为明确外部依赖，同时监督可安全重建的边缘进程，可获得崩溃恢复而不越过开发实例边界。

## ADR-011 第一版产品化固定使用 ngrok 并增加本机引导体验

- 状态：Accepted
- 日期：2026-08-17
- 决策：第一版继续使用现有 ngrok HTTPS/OAuth 和回环核心，不切换 Cloudflare，不购买域名。新增统一首次运行入口、本机回环分享页、当前 HTTPS 地址、仅包含 URL 的本地二维码、脱敏状态与故障引导，并收敛安装、自启、停止和卸载流程。
- 用户边界：电脑主人使用自己的 ngrok 账号和 Authtoken；手机用户不注册 ngrok，只扫描二维码并使用被精确授权的 GitHub/Microsoft 身份。项目不得代注册外部账号、内置开发者 token 或自研共享密码。
- 安全边界：分享页使用独立回环端口，不占 DSH URL 空间；二维码只编码 HTTPS URL，不携带任何认证凭据。DSH 与核心网关继续只监听回环，自动化只管理网关和 ngrok，不管理 DSH。
- 原因：当前 ngrok 路径已完成真实认证、回环安全与故障恢复验证。第一版的最大缺口是普通用户的安装/分享体验和移动端完整验收，而不是替换隧道供应商。先完成同一架构上的产品化可以减少变量并复用已验证安全边界。
- 详细方案：[`RELEASE_V1_PLAN.md`](RELEASE_V1_PLAN.md)。

## ADR-012 Cloudflare Named Tunnel + Access 延后为第一版之后的正式路线

- 状态：Accepted as roadmap；不属于第一版完成条件
- 日期：2026-08-17
- 决策：第一版稳定后再评估迁移到 Cloudflare Named Tunnel + Access。迁移保留代理核心、回环监听、同源策略、JWT 二次验证和本机二维码体验，只替换公网隧道与身份入口。
- 部署边界：部署者需要自己的 Cloudflare 账号、受控域名、Named Tunnel 和 Access 应用；手机用户不需要 Cloudflare 账号，可按策略使用邮箱一次性验证码。`<UUID>.cfargotunnel.com` 仅作为 Tunnel 路由目标，不作为最终浏览器 hostname。
- 人工门禁：真实域名、账号、Tunnel token、Access 策略和外部发布必须由人工负责人批准；迁移时重新核对官方免费范围、限制与价格，不在当前文档中承诺永久无限免费流量。

## ADR-013 在统一回环页提供有界 OAuth 会话策略

- 状态：Accepted
- 日期：2026-08-17
- 决策：保留默认无操作/最长会话 8h/24h，在统一本机页面提供 1–168 小时整数设置，要求最长值不小于无操作值。页面不提供“永不过期”，168 小时是第一版保守安全上限，不冒充 ngrok 官方硬限制。
- 生效方式：分享服务只接受精确回环 Host/Origin、同源 Fetch Metadata、JSON、小请求体和每进程随机 CSRF token；确认后原子写一次性请求。监督器原子更新私有配置，受控重建 ngrok/核心入口并轮换 relay 凭据，不管理 DSH。
- 原因：24 小时对个人跨日使用可能偏短，但高权限 DSH 不应无限延长登录。ngrok 官方文档定义 `idle_session_timeout` 与 `max_session_duration` 的语义但未公布数值硬上限，因此采用明确的项目上限，避免把供应商未知限制写成事实。
- 非目标：OAuth 时长不是 WebSocket、手机后台或网络链路的可用性保证；停止、卸载和身份规则修改仍不开放为页面操作。

## ADR-014 移动 UI 采用插件优先、阻断项优先的分层兼容策略

- 状态：Accepted
- 日期：2026-08-17
- 决策：第一版不进行 DSH 全面响应式重构，只修复真实 Android/iPhone/iPad 上导致控件不可见、不可点击、软键盘遮挡或功能无法完成的阻断问题。全局安全区、触控尺寸、工具栏换行和弹层视口约束优先使用独立 `dsh.client` 兼容插件并通过 overlay 加载；不得由网关改写 DSH HTML/CSS。
- 稳定性门禁：插件只能依赖 DSH 正式 slot、语义属性或版本固定且有自动化验证的 DOM 契约，不得把构建后 CSS Module 哈希类当作长期接口。缺少稳定钩子且问题确实阻断第一版时，才允许使用目标明确、版本固定、可检查、可回滚的最小 DSH 补丁。
- 图片选择例外：手机相册/相机没有原生入口是已确认功能缺口，且现有 InputBar 图片 intake 没有等价外部插件接口；继续使用已准备的三文件最小补丁，不把它降级为后续视觉优化。
- 延后范围：不影响功能完成的文字拥挤、视觉密度和全面设置页美化记录为已知体验项，进入第一版后的移动体验版本。任何后续插件仍需桌面回归和 Android/iPhone/iPad 实机验证。
- 原因：固定源码证明 Client Module System 会管理插件注入样式，技术路线可行；但主要组件使用 CSS Modules，广泛外部覆盖会产生升级漂移。朋友平板已反馈总体操作正常，当前更适合用真实复现驱动小范围修复，而不是在缺少截图和设备数据时写宽泛 CSS。
