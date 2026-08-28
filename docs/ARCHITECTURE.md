# 架构（V2）

DSH Remote Web Gateway V2 = **DSH 原生插件**。插件在 DSH 进程内注册管理 RPC，并在本机回环端口启动认证网关；Cloudflare Quick Tunnel 只负责公网传输，**不承担任何认证**。

## 数据路径

```text
Phone / Tablet Browser
        ↓ HTTPS
Cloudflare Quick Tunnel（传输层，仅转发；URL ≠ 权限）
        ↓ 出站加密隧道（电脑主动连接，无入站端口）
127.0.0.1 Remote Web Gateway（配对 / 设备会话认证）
        ↓ 仅回环 HTTP 代理
127.0.0.1 DSH Web（原样透明代理）
        ↓
Agent / Session / Tools（DSH 本机能力）
```

- **Tunnel 是电脑主动出站建立的**：cloudflared 连接 Cloudflare 边缘，电脑没有任何入站端口。
- **DSH 与网关都只监听 `127.0.0.1`**：无公网监听、无路由器端口转发、无需 VPS。
- 网关是透明代理：不重写 DSH UI、不设业务白名单、不隐藏功能。
- 认证覆盖所有 HTTP 请求与 WebSocket upgrade；健康检查走独立回环端口。

## 组件与职责

| 组件 | 说明 |
|---|---|
| `plugin`（host） | DSH 插件宿主：解析 DSH_HOME、启动网关、注册 loopback RPC、更新器、GitHub 服务 |
| Gateway | 回环反向代理 + 配对/设备会话认证 + `/pair` 配对页 |
| Pairing Service | 一次性配对票（32B secret + 8 位码），单次认领、5 分钟 TTL、全局限速 |
| Device Session Store | 设备会话（raw token 仅存 cookie；磁盘只存 SHA-256）；可撤销、持久化、默认 30 天 |
| Public Origin Controller | 隧道 URL 校验后才打开公网来源；隧道停止/崩溃先关闭 |
| Quick Tunnel Service | cloudflared 生命周期 + 供应链校验（固定版本/SHA-256/Authenticode）|
| Downloader / 网络适配 | cloudflared 二进制下载：网络路径（自定义代理 → 环境代理 → 系统代理 → 直连）× 下载源（官方源 → 已验证备用镜像）；镜像只是传输路径，验证标准不变 |
| UpdateService | npm latest 检查 + GitHub Releases 回退源（只读信号）+ GitHub notes + `dsh plugin update` 应用 + 版本复验 |
| GitHubAuthService | Device Flow（空 scope、令牌不落盘、流有界）；绑定身份 = 不可变数字 ID |
| Phone UI 注入层（client） | 仅当设备分类为明确手机时注入手机样式与抽屉；平板/桌面使用 DSH 原生界面 |

## 管理面（loopback-only）

- 管理 RPC 使用 DSH 官方 loopback 机制（`authority: 'loopback'`，拒绝非 loopback Host/跨站标记）。
- 网关在公网侧 deny 同一前缀（`deniedPublicPaths`），双重防线：即使持有有效设备会话，公网也无法调用开启/停止/撤销/更新/GitHub 绑定。
- 公网 GitHub 登录只做一件事：身份匹配允许列表后**签发普通 Device Session**，不暴露任何管理端点。

## 认证模型

```text
public URL ≠ credential
QR secret / 8 位码 = 同一张一次性配对凭据（5 分钟，单次认领，任一使用整体作废）
配对成功 → 长寿命 Device Session（cookie: Secure/HttpOnly/SameSite=Lax，默认 30 天）
可选：GitHub Device Flow → 身份匹配 → 同样签发 Device Session
```

- **Pairing bootstrap**：首次开启远程控制时，Host 在 Tunnel Ready 后发放唯一初始配对票；二维码内容为 `https://<origin>/pair#<secret>`（secret 只在 URL fragment）。配对页读取 fragment 后先清除再认领，query 串携带凭据一律拒绝。
- 撤销设备/撤销全部对两种来源的会话统一生效。
- 隧道停止或 URL 变化时，所有未使用配对票立即失效。

## Quick Tunnel 生命周期

- 开启 → 二进制发现与校验（PATH 候选必须 Authenticode Valid + Cloudflare 签名；缓存每次启动复验固定 SHA-256；损坏自动重下）→ 启动 `cloudflared tunnel --url http://127.0.0.1:<gatewayPort>`（http2、无自动更新）→ **两阶段就绪**：
  1. hostname 获取（URL 横幅）→ phase `connecting`；
  2. cloudflared 自身输出 `Registered tunnel connection` → phase `ready`（默认 60 秒超时，超时 fail-closed）。
- **hostname 获取 ≠ ready**：二维码与初始配对票只在 `ready` 后出现，避免首次请求落在 Cloudflare 尚未注册 connector 的窗口（1033）。
- 停止：先关闭公网来源再结束进程；崩溃：立即关闭公网来源。无孤儿进程残留。
- 每次开启获得新的临时 hostname；旧地址与旧配对票随之失效。

## 运行时状态（持久化）

- 状态与缓存目录位于 DSH_HOME 下的插件目录（Windows 上 ACL 限制为当前用户 + SYSTEM）：
  - `devices.json`：设备会话（只存 SHA-256，绝无 raw token）；
  - `github-auth.json`：绑定的 GitHub 身份（只存不可变数字 ID，绝无令牌）；
  - `update-state.json`：更新检查时间与最近看到版本；
  - `network-config.json`：下载网络/下载源设置；
  - `bin/cache/`：受管 cloudflared 二进制缓存。
- 状态文件损坏时 fail-closed（插件报 `startup-failed`，不静默清空设备列表）。

## 安全边界要点

- 非回环监听：无。路由器端口转发：无。公网入站端口：无。
- 进入 DSH 的请求已删除身份断言/转发头；Host/Origin/Fetch Metadata 栅栏与回环同源规范化保持一致。
- 公网 HTTPS 只在 Cloudflare 边缘终结（传输层加密）；本项目不声称应用层端到端加密。
- 管理面（开启/停止、撤销、更新、GitHub 绑定）公网不可达。
- 详细风险与剩余项见 [THREAT_MODEL.md](THREAT_MODEL.md)。

## Legacy V1

V1 的 ngrok 架构（ngrok 托管 OAuth + 回环核心 + Windows 登录任务监督器）不再作为默认路径；历史细节见 V1 文档（已标记 Legacy）。
