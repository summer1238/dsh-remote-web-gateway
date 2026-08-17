# 威胁模型

## 受保护资产

- DSH 工作区文件、会话、消息、模型与推理配置、工具授权、凭据状态、插件和全局配置。
- DSH 进程可执行的本机命令、文件读写和网络访问能力。
- Cloudflare/ngrok Tunnel token、Access/OAuth 应用配置和用户身份会话。

## 信任边界

- 互联网和任意网页不可信。
- Cloudflare Access/Tunnel 是正式参考入口的外部安全依赖；ngrok OAuth/Tunnel 是当前个人试运行入口的外部依赖；本机仍分别验证 Access 断言或每轮随机 relay 凭据。
- `cloudflared`、网关与 DSH 运行在同一受信电脑，但用不同回环端口和最小权限进程隔离。
- 已通过 Access 策略且在本地白名单中的用户被授权获得完整 DSH Web UI 能力；这等价于远程操作当前电脑上的 DSH，属于高权限身份。

## 主要威胁与控制

| 威胁 | 控制 | 验证 |
|---|---|---|
| 未认证公网访问 | Access 策略、Tunnel 侧 JWT 检查、网关二次验签 | 缺失/伪造/错误 aud/issuer/过期 token 测试 |
| ngrok 端点被陌生账号登录 | ngrok OAuth + 登录后 identity email/provider user ID 精确拒绝规则；有界会话；本地机器凭据二次校验 | 未授权身份实测、网关缺失/错误 relay token 测试 |
| DNS rebinding / Host spoof | 公开 Host 精确匹配；DSH 上游固定回环 Host | Host 变体与重复头测试 |
| CSRF / 恶意网页 WebSocket | Origin 精确匹配、Fetch Metadata 拒绝 cross-site；unsafe/upgrade 强制 Origin | HTTP 与 upgrade 跨站测试 |
| 恶意网页修改本机会话策略 | 分享页 POST 要求精确回环 Host/Origin、`Sec-Fetch-Site: same-origin`、JSON、小请求体、每进程随机 CSRF token 和人工确认；输入限制 1–168 小时且待处理请求不可覆盖 | 缺失安全头、错误 token、越界与并发提交测试 |
| 绕过网关直接访问 DSH | DSH 仅绑定 `127.0.0.1`；主机防火墙不得转发该端口 | 监听地址检查 |
| Tunnel 凭据泄漏 | token 不入仓库；最小范围 Tunnel；Access audience 固定；可轮换 | 敏感信息扫描与部署核查 |
| ngrok 安装包或已安装工具被替换 | 仅固定 ngrok 官方 HTTPS/Equinox x64 URL；解压后及每次 Setup/入口启动前强制 Authenticode `Valid`、发布者 `ngrok, Inc.` 和 v3 版本检查；不可信文件不执行，失败时不覆盖现有工具 | 假下载、错误签名者拒绝、显式强制替换、运行时先验拒绝和已验证版本复用测试；真实现有二进制复验 |
| 私有配置 ACL 被污染或不可读 | 已有 `.private` 只读精确校验，失败时不写配置或注册任务；恢复工具固定唯一目标、要求 High-impact 确认并复核两主体 DACL | 临时目录首次/重复恢复、内容保留和独立 ACL 验证；真实恢复仍需人工批准 |
| Dashboard 截图泄漏 relay 凭据 | 不分享 Traffic Policy 原文或截图；暴露后在维护窗口重建入口以轮换每轮随机 relay 凭据 | 文档检查与受控重启验证 |
| 身份头冒充 | 验证 JWT 签名、issuer、audience、时间和邮箱；转发前删除头 | 假 JWKS 集成测试 |
| 请求走私/协议歧义 | Node 标准 HTTP parser；代理库；拒绝非法 upgrade；不拼接原始请求 | 畸形头和连接测试 |
| 上传导致内存耗尽 | 请求体流式转发，不在网关缓冲；由 DSH 自身上限负责业务限制 | 大 multipart 流测试 |
| 下载或事件流被截断 | 响应流、EventSource/SSE 与 WebSocket 直接背压转发 | 下载、SSE 首帧/后续帧、WebSocket 长连接/断线测试 |
| 日志泄密 | 结构化最小日志；只允许事件、方法、去 query 的 path 和 status 等运维字段，不记录敏感头、query、body 或身份值 | 日志断言与扫描；假 API 503 诊断测试 |
| 点击劫持 | `frame-ancestors 'none'` 与 `X-Frame-Options: DENY` | 响应头测试 |

## 明确不接受

- DSH 或网关绑定 `0.0.0.0`、公网 IP 或 LAN 地址。
- Basic Auth、共享长密码、URL token、只检查某个头是否存在，或允许关闭验签。
- 为了让远程功能通过而移除 DSH 功能、降低 DSH 权限检查，或把真实凭据复制到移动端。
- 未经人工批准连接真实域名、Access 应用、Tunnel token 或生产 DSH home。

## 剩余风险

- 获准用户拥有与本机 DSH UI 相同的高权限能力；账号接管可导致电脑端代码执行，必须在 Access 层要求强身份和短会话。
- Cloudflare 是传输与身份元数据处理方；内容在 Cloudflare edge 解 TLS，不是端到端密文。需要对云提供商零内容信任时，应改用设备 VPN 或应用层端到端设计。
- 浏览器、DSH 和第三方插件的未知漏洞仍可能被已认证用户触发；版本固定、快速撤销 Tunnel 和回滚是必要控制。
- ngrok 入口由第三方终止 TLS 并执行 OAuth；托管 OAuth 官方定位更适合起步和开发，长期生产应使用自建 OAuth 应用或其他正式入口。免费端点的海外网络可达性和配额也不由本机控制。
- OAuth 会话上限不等于连接可用性保证：移动系统休眠、网络切换、运营商链路、ngrok 端点或本机进程变化都可能提前断开 HTTP/WebSocket。项目不提供“永不过期”选项，第一版 168 小时上限是本地安全策略而非供应商承诺。
- Windows 所有权与 DACL 恢复属于高影响本机操作；即使脚本固定目标并保留内容，也必须由电脑主人明确批准，且真实目录可能要求提升权限。未恢复时应保持入口关闭，不能通过授予 Users/Everyone 规避。
