# 架构

## 版本路线

- **第一版当前入口**：ngrok 托管 HTTPS/OAuth → 回环核心网关 → 回环 DSH。当前工作只在该路径上完善首次运行、二维码分享、生命周期和移动端完整验收。
- **第一版之后的正式路线**：Cloudflare Access → Cloudflare Named Tunnel → 回环核心网关 → 回环 DSH。第一版不创建真实 Cloudflare 资源或购买域名。
- **条件性备选**：公网 IP + mTLS 仅在真实公网地址、证书自动续期和人工批准均满足时部署，不是第一版默认路线。

三条入口复用同一个透明代理核心和 DSH 同源规范化边界。版本范围、当前缺口、自动化引导和迁移门禁见 [`RELEASE_V1_PLAN.md`](RELEASE_V1_PLAN.md)。

## 数据路径

```text
Mobile/Desktop Browser
  HTTPS + Access session
        |
Cloudflare Access (identity policy, MFA/session policy)
        |
Cloudflare Tunnel edge
  encrypted outbound tunnel
        |
cloudflared on PC (Access JWT pre-validation)
        |
127.0.0.1:8787  DSH Remote Web Gateway
  JWT signature/iss/aud/email verification
  public same-origin and Fetch Metadata checks
  identity-header stripping
  Host/Origin normalization
        |
127.0.0.1:3080  official `dsh web`
```

浏览器只能看到公开 HTTPS origin。电脑端没有公网监听端口：`cloudflared` 主动建立隧道连接，网关和 DSH 都只绑定 IPv4 回环。

## 无域名公网 IP 路径

```text
Mobile Browser + per-device client certificate
  HTTPS + mandatory mTLS
        |
0.0.0.0:443 Direct Edge
  public server certificate for the IP address
  client CA verification
  public same-origin checks
        |
127.0.0.1:8787 DSH Remote Web Gateway
  private relay credential verification
  repeated same-origin checks and identity-header stripping
        |
127.0.0.1:3080 official `dsh web`
```

Direct Edge 是独立公网进程，不与核心网关合并监听。最终用户身份由每台设备独立的 mTLS 客户端证书建立；随机 relay token 只认证“受信边缘到回环核心”的机器连接，不作为用户密码。Direct Edge 覆盖客户端同名头，核心网关验证后在进入 DSH 前删除它。

## ngrok 个人试运行路径

```text
Mobile Browser
  HTTPS + Microsoft/GitHub OAuth session
        |
ngrok managed HTTPS edge + exact email/provider user ID policy
  encrypted outbound tunnel
        |
127.0.0.1:8787 DSH Remote Web Gateway
  per-run relay credential verification
  public same-origin checks and identity-header stripping
        |
127.0.0.1:3080 official `dsh web`
```

ngrok 模式是第一版公网入口，当前承担真实设备验证和单用户个人使用。Traffic Policy 的 OAuth action 成功后继续执行精确身份拒绝规则，再先删后加私有 relay header，防止客户端通过重复头冒充边缘。核心不信任“头存在”，而是校验每次启动生成的 256 bit 随机值；浏览器看不到该值。登录任务监督器管理 ngrok 与网关进程恢复，但不管理 DSH。首次运行向导、二维码分享页和真实当前监督器整合已经实现并验证；等价新电脑安装仍待完成，因此不能描述为已经完成一键安装验收。

本机分享服务另提供一个刻意收窄的会话策略控制面：页面先取得每进程随机 CSRF token，再以精确回环 Host/Origin、同源 Fetch Metadata 和 JSON POST 提交 1–168 小时的无操作/最长会话值。服务只原子写入临时请求；监督器消费请求、原子更新私有配置并重建 ngrok/核心入口和 relay 凭据。该流程会造成短暂远程断线，但不触碰 DSH。设置停止、卸载和身份规则不属于此控制面。

## 透明代理范围

认证完成后，除网关进程自己的独立健康端口外，公开 origin 的所有 path、query、HTTP method、请求体和响应体都交给 DSH。该规则覆盖当前已知的 SPA 资源、`/plugins/*`、`/api/*`、两条 WebSocket、开发态 `/plugins/events` EventSource/SSE，以及未来由同一 origin 增加的通信通道；网关不维护 DSH 功能列表。

## 双重请求验证

Cloudflare Access 是第一层授权。`cloudflared` 配置 `originRequest.access.required`，在转给本机网关前验证应用 token。网关再使用 Cloudflare 团队 JWKS 验证 `Cf-Access-Jwt-Assertion` 的签名、issuer、audience、有效期、token type 和本地邮箱白名单。任何网络、JWKS 或解析错误都拒绝请求。

网关在 HTTP 与 WebSocket upgrade 上使用相同策略：

1. `Host` 必须精确等于配置的公开 HTTPS authority。
2. `Sec-Fetch-Site: cross-site` 一律拒绝。
3. 存在 `Origin` 时必须精确等于公开 origin；所有非安全 HTTP method 和 WebSocket 必须携带该 Origin。
4. JWT 验证通过后才允许连接上游。

## DSH 信任栅栏适配

DSH 当前把一部分高权限 RPC 固定为回环 Host，并要求 Origin 与 Host 一致。网关在完成公开侧认证和同源校验后，将上游 `Host` 设为 `127.0.0.1:<dsh-port>`，将存在或必需的 `Origin` 设为该上游 origin。来自 Cloudflare/客户端的身份断言、Cookie、Authorization 和转发身份头不会传入 DSH。

该适配不扩大未认证可达面：网关源站只监听回环，所有 HTTP 和 upgrade 都在连接 DSH 前 fail closed。它只让已经通过网关授权的浏览器获得与电脑本地浏览器相同的完整 DSH 能力。

## 生命周期与失败语义

- 启动先验证全部配置，再建立监听；缺失或不安全配置直接退出。
- DSH 不可达时 HTTP 返回不含内部细节的 502，WebSocket 握手关闭。
- 收到终止信号后停止接收新连接，关闭空闲连接并在有界宽限期后销毁遗留 socket。
- 日志不记录查询、请求/响应体、Cookie、JWT、Authorization、邮箱或 DSH 内容。
- Windows 登录任务以当前用户 Limited 权限运行监督器；故障恢复轮换机器凭据，不停止或重启 DSH。

## 参考部署与可替换边界

实现提供 Cloudflare Access assertion 与 trusted relay 两个核心认证适配器；Direct Edge mTLS 和 ngrok OAuth 都只能在完成各自用户/设备认证后使用后者。代理核心、同源策略和 DSH 规范化独立于入口；不得增加“跳过认证”模式。公网 IP 模式仅在强制 mTLS、可信服务器证书、证书自动续期和回环核心同时成立时允许部署。第一版固定使用 ngrok 托管 OAuth；第一版稳定后再评估 Cloudflare Named Tunnel + Access 或自建 OAuth，真实迁移必须重新完成外部账户和安全门禁。
