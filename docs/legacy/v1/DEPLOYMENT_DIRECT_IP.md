> **⚠️ Legacy V1 文档**：本机公网 IP + mTLS 是 V1 时代的备选部署方案，非 V2 默认路径（V2 默认 Cloudflare Quick Tunnel）。未经人工负责人批准不得开放入站端口。

# 本机公网 IP + mTLS 部署

该模式不需要域名，也不要求手机安装 VPN App。手机浏览器需要一次性导入专属客户端证书；这是设备身份凭据，不是应用软件。

## 数据路径

```text
Mobile browser + client certificate
  -> HTTPS to public IPv4:443
  -> Direct Edge (public TLS + mandatory mTLS)
  -> http://127.0.0.1:8787 + private relay credential
  -> DSH Gateway (same-origin policy + relay verification)
  -> http://127.0.0.1:3080 official DSH Web UI
```

公网进程只能是 `direct-edge-entry`。核心网关和 DSH 继续只监听 IPv4 回环。客户端不能直接提供可信中继头；边缘代理会覆盖该头，核心网关又会在转发 DSH 前删除它。

## 前置条件

- [本机公网入口就绪检查](LOCAL_NETWORK_READINESS.md)全部通过。
- 路由器 WAN IPv4 确认为可入站公网地址，且外部 TCP 80/443 能到达本机。
- Windows 防火墙只为边缘进程开放 TCP 80/443；不开放 3080、8787、8788。
- Node.js 满足 `^22.19 || >=24`。
- Posh-ACME 4.28 或更高版本；其当前版本支持 IP identifier、ACME Profile 和 HTTP WebSelfHost 插件。
- 每台获准手机/平板拥有独立客户端证书，不能在多台设备共享同一个 PFX。

## 公网 IP 服务器证书

Let’s Encrypt 从 2026-01 起正式签发公网 IPv4/IPv6 证书。IP 证书必须选择 `shortlived` profile，有效期约 160 小时，因此不能人工续期。

先在提升权限的 PowerShell 中安装并使用 staging：

```powershell
Install-Module Posh-ACME -RequiredVersion 4.32.0 -Scope CurrentUser
Import-Module Posh-ACME
Set-PAServer LE_STAGE
Get-PAProfile shortlived
$pluginArgs = @{}
$cert = New-PACertificate -Domain '<PUBLIC_IP>' -Name 'dsh-direct-ip' `
  -Plugin WebSelfHost -PluginArgs $pluginArgs -Profile shortlived `
  -CertKeyLength ec-256 -AlwaysNewKey -AcceptTOS -Contact '<CONTACT_EMAIL>'
$cert | Format-List
```

`WebSelfHost` 使用公网 TCP 80 回答 HTTP-01。staging 完整通过后，切换 `LE_PROD` 并重新创建 production order。不要把公网 IP、联系邮箱、账户密钥、证书私钥或 PFX 写入仓库。

每天随机时刻运行一至两次以下任务；不要加 `-Force`：

```powershell
Import-Module Posh-ACME
Set-PAServer LE_PROD
Set-PAOrder -Name 'dsh-direct-ip'
Submit-Renewal
```

Posh-ACME 根据续期窗口/ARI 决定是否真正续期。Direct Edge 每 30 秒检查证书、私钥和客户端 CA 文件，成功更新后热加载，加载失败则继续使用旧证书并记录最小化告警。

## 核心网关配置

使用密码学随机数生成机器中继令牌：

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

核心网关环境：

```dotenv
GATEWAY_PORT=8787
GATEWAY_HEALTH_PORT=8788
DSH_UPSTREAM_URL=http://127.0.0.1:3080
PUBLIC_ORIGIN=https://<PUBLIC_IP>
GATEWAY_AUTH_MODE=trusted-relay
TRUSTED_RELAY_TOKEN=<RANDOM_BASE64URL_TOKEN>
```

启动 `pnpm start` 后，确认 8787/8788 只监听 `127.0.0.1`。

## Direct Edge 配置

边缘环境必须使用与核心网关相同的 `PUBLIC_ORIGIN` 和 `TRUSTED_RELAY_TOKEN`：

```dotenv
DIRECT_EDGE_PORT=443
DIRECT_EDGE_UPSTREAM_URL=http://127.0.0.1:8787
PUBLIC_ORIGIN=https://<PUBLIC_IP>
TRUSTED_RELAY_TOKEN=<RANDOM_BASE64URL_TOKEN>
DIRECT_EDGE_CERT_FILE=<ABSOLUTE_FULLCHAIN_PEM_PATH>
DIRECT_EDGE_KEY_FILE=<ABSOLUTE_PRIVATE_KEY_PEM_PATH>
DIRECT_EDGE_CLIENT_CA_FILE=<ABSOLUTE_CLIENT_CA_PEM_PATH>
```

使用 `pnpm start:edge` 启动。边缘只接受 TLS 1.2 或更高版本并强制验证客户端证书；没有证书或证书不是由配置的客户端 CA 签发时，请求不会进入 HTTP/DSH 层。

## 手机证书与撤销

- 客户端 CA 私钥离线保存，不交给 Direct Edge。
- 每台设备签发不同序列号、不同私钥和有限有效期的 clientAuth 证书，导出为带强密码的 PKCS#12/PFX。
- PFX 通过本地 USB、受控局域网或其他独立安全通道传给设备；不要通过当前 DSH 网关下载。
- iPhone/iPad 导入描述文件后需在系统中确认身份凭据；Android 导入为 VPN/应用用户证书。实际系统文案随版本变化，以真机测试记录为准。
- 设备丢失时，把对应证书加入边缘拒绝列表或换发客户端 CA，并立即停止/重启边缘完成撤销。正式上线前需补充自动 CRL/序列号拒绝机制。

## 当前上线门禁

此文档描述的代码链路已通过自动化 mTLS、HTTP、WebSocket 测试，但本机公网/NAT、生产 IP 证书、真机证书导入和真实 DSH 全功能测试尚未完成。未通过这些门禁前，不得把该模式标记为正式上线。
