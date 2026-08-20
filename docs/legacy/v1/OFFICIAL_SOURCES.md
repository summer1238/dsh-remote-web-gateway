> **⚠️ Legacy V1 文档**：V1 时代官方资料核对记录，仅作历史参考。

# 官方资料核对

核对日期：2026-08-17。

- DeepSeek Harness 本地固定源码：`D:\dev\deepseek-harness`，commit `47f943859bef60e4160492346772ded9b24f765a`。
- Cloudflare Access JWT 验证：https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/
- Cloudflare Tunnel origin 参数与 Access 必需校验：https://developers.cloudflare.com/tunnel/advanced/origin-parameters/
- Cloudflare Tunnel 路由：https://developers.cloudflare.com/tunnel/routing/
- Cloudflare Tunnel WebSocket 支持：https://developers.cloudflare.com/cloudflare-one/faq/cloudflare-tunnels-faq/
- Cloudflare Access session：https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/
- 维护中的 HTTP/WebSocket 代理实现：https://github.com/sagemathinc/http-proxy-3
- ngrok OAuth Traffic Policy action：https://ngrok.com/docs/traffic-policy/actions/oauth
- ngrok OAuth 端点保护：https://ngrok.com/docs/traffic-policy/examples/oauth-protection
- ngrok 请求头先删除后添加语义：https://ngrok.com/docs/traffic-policy/actions/add-headers
- GitHub REST “Get a user”：https://docs.github.com/en/rest/users/users#get-a-user

当前官方资料说明：Access 将应用 JWT 放入 `Cf-Access-Jwt-Assertion`；源站应验证签名、issuer 与 application audience；`cloudflared` 的 `originRequest.access.required` 可在本地 connector 再验证；Tunnel 支持 WebSocket，并由本机主动连接 Cloudflare 网络。

ngrok 官方资料说明：OAuth 是 Agent Endpoint 可用的非终止 action，成功登录后继续执行后续 policy；Microsoft 与 GitHub 均提供 managed app；可使用 `actions.ngrok.oauth.identity.email` 做精确身份限制。`add-headers` 对已有同名头只追加，因此 policy 必须先 `remove-headers` 再注入可信 relay header。

GitHub 官方资料说明：`GET /users/{username}` 返回公开账号资料，公开资源查询可不认证，推荐 `application/vnd.github+json`；响应包含 `login` 和数字 `id`。GitHub 同时说明 login 可能变化而数字 ID 是 durable identifier，因此首次运行只把用户名用于现场查询和确认，最终授权规则仍保存数字 ID。
