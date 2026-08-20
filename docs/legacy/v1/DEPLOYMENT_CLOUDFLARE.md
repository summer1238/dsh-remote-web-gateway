> **⚠️ Legacy / 参考文档**：本文是 V1 时代「正式路线」的 Cloudflare Named Tunnel + Access 架构参考，**不是当前路径**。V2 当前使用 Cloudflare Quick Tunnel（传输层，无认证接管）。未经人工负责人批准，不得依据本页创建真实域名、Named Tunnel、Access 应用或凭据。

# Cloudflare 参考部署

> 本页是第一版之后的正式架构参考，不是当前第一版操作步骤。第一版固定使用 ngrok，范围和迁移门禁见 [`RELEASE_V1_PLAN.md`](RELEASE_V1_PLAN.md)。未经人工负责人批准，不得依据本页创建真实域名、Named Tunnel、Access 应用或凭据。

本页是准备清单，不授权 Codex 创建外部账户、域名、Tunnel 或真实密钥。正式部署必须由人工负责人批准并提供目标值。

## 前置条件

- 一个由 Cloudflare 管理 DNS 的专用 hostname，例如 `dsh.example.com`。
- Cloudflare Zero Trust 团队、Named Tunnel 与 Self-hosted Access application。
- Access policy 只允许指定身份，建议要求 MFA；本地 `CF_ACCESS_ALLOWED_EMAILS` 再次列出同一批邮箱。
- Node.js `^22.19 || >=24`、已构建的本网关，以及与兼容性清单一致的 DSH 版本。
- Windows 防火墙和路由中不存在把 3080、8787、8788 暴露到 LAN/公网的规则。

## 1. 配置 Access

1. 为唯一公开 hostname 创建 Self-hosted application，不使用通配 hostname。
2. 建立显式 Allow policy，只包含实际操作者；不要使用 Everyone。
3. 启用身份提供商 MFA 或 Access 的认证方法要求，设置与风险匹配的短 session。
4. 复制 Application Audience (AUD) tag；它同时写入 `cloudflared` 配置与网关 `CF_ACCESS_AUDIENCE`。
5. 记录团队域 `https://<team>.cloudflareaccess.com`；它写入 `CF_ACCESS_TEAM_DOMAIN`。
6. 对该 hostname 禁用缓存；WebSocket 保持启用。不要创建绕开 Access 的第二条公开路由。

## 2. 启动隔离的 DSH Web profile

DSH 必须保持回环绑定，并加载仓库提供的独立 overlay：

```powershell
dsh web --patch D:\dev\dsh-remote-web-gateway\deploy\dsh\remote-web.overlay.yml --host 127.0.0.1 --port 3080
```

overlay 只把官方自动目录选择器替换为官方 `directory-picker-browse` 双面组合；它不隐藏或删除工作区能力。其他 Web profile 功能保持原样。

启动后核查监听：

```powershell
Get-NetTCPConnection -State Listen -LocalPort 3080 | Select-Object LocalAddress,LocalPort,OwningProcess
```

`LocalAddress` 必须是 `127.0.0.1`。

## 3. 启动网关

把 `.env.example` 的值配置到 Windows 服务账户或进程环境中；不要把真实值提交到仓库。构建和启动：

```powershell
pnpm install --frozen-lockfile
pnpm run check
pnpm start
```

核查 8787 与 8788 同样只监听 `127.0.0.1`。`http://127.0.0.1:8788/healthz` 是本机 liveness；不要把 8788 放进 Tunnel。

## 4. 启动 Tunnel

复制 `deploy/cloudflared/config.yml.example` 到仓库外受限目录并替换占位符。不要设置 `httpHostHeader`：网关需要看到公开 Host 完成第一道 Host 校验；只有网关到 DSH 的第二跳才改写为回环 Host。

先验证 ingress，再安装服务：

```powershell
cloudflared tunnel ingress validate
cloudflared tunnel run <tunnel-name>
```

确认前台验证完成后，才按 Cloudflare 的 Windows 服务流程安装。Tunnel credentials 文件和 token 不得放入仓库、日志或命令历史。

## 5. 验收

1. 未登录访问公开 hostname，必须被 Access 拦截，不能看到 DSH HTML、资产或 WebSocket 101。
2. 非白名单身份即使能取得其他 Access token，也必须被网关拒绝。
3. 登录后核对页面、Workspace/Session、模型与 effort、消息/停止、工具授权、设置、插件、上传、下载和目录浏览。
4. 浏览器 DevTools 中所有业务请求必须是 HTTPS/WSS，同 origin；不能出现 `http://127.0.0.1` 混合内容。
5. 断开 `cloudflared`、网关与 DSH 各一次，验证页面显示重连/失败且服务恢复后可继续。
6. 在 Android Chrome、iPhone Safari、iPad Safari 执行 `docs/COMPATIBILITY.md` 的实机矩阵并记录版本与证据。

## 撤销与回滚

出现安全事件时按顺序：禁用 Access application 或 Tunnel route、停止 `cloudflared`、停止网关、保留 DSH 回环运行以供本机处置、轮换 Tunnel credentials 和受影响身份 session。回滚网关不得把 DSH 改为非回环监听。
