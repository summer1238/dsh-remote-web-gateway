# DSH Remote Web Gateway

DeepSeek Harness 现有 Web UI 的安全远程入口。项目不复制或裁剪 UI，而是在严格认证后透明代理静态资源、HTTP API、WebSocket、EventSource/SSE、上传和下载。

当前实现支持三种经过相同代理核心的入口。**第一版产品化只继续推进 ngrok 入口**；Cloudflare 与公网 IP 路线保留为后续参考，不是当前完成条件：

- 后续正式路线：Cloudflare Access/HTTPS → Cloudflare Named Tunnel → 本机验签网关；电脑无需开放公网入站端口。
- 公网 IP/HTTPS + 强制客户端证书（mTLS）→ 本机 Direct Edge → 回环网关；无需域名，但要求真实公网/NAT 和短期 IP 证书自动续期。
- 第一版入口：ngrok 托管 HTTPS/OAuth → 回环网关；无需购买域名、开放路由器端口或安装手机 App，用于个人远程使用和完整移动浏览器验收。

三种入口最终都只连接 `http://127.0.0.1:3080` DSH Web profile，不直接暴露 DSH。

核心网关、认证隧道、进程恢复、统一首次运行脚本和仅回环开放的“设置、状态与手机分享”页面均已实现。只清理网关并保留 DSH 的等价新电脑真人演练已跑通签名 ngrok 安装、锁文件依赖、身份配置、后台任务、扫码和实际 DSH 操作；真实手机和平板也确认主要操作功能正常。完整卸载/恢复、设备明细和图片选择补丁仍是正式验收门禁，因此当前版本仍标记为发布候选而不是最终完成版。

## 五分钟开始（Windows 第一版）

准备条件：Windows x64 电脑、DSH 已安装；Node.js 为 `^22.19` 或 `>=24`；已安装 `pnpm 11.19.0`；电脑主人能注册自己的 ngrok 账号和 GitHub 账号。无需购买域名、开放路由器端口或在手机安装 App。Android、iPhone 和 iPad 均可作为浏览器客户端；macOS 作为网关宿主不属于第一版支持范围。

1. 在独立 PowerShell/Windows Terminal 中启动 DSH，并保持这个终端运行：

   ```powershell
   pnpm dsh web
   ```

2. 打开另一个 PowerShell，进入本项目并运行统一向导：

   ```powershell
   .\scripts\Setup-NgrokGateway.ps1
   ```

3. 按向导处理缺失依赖/ngrok。首次提示尚未配置 Authtoken 时，按页面图示在 ngrok 控制台找到 token，只在本机执行 `ngrok config add-authtoken`，然后重新运行上面的 Setup。GitHub 身份配置分两步：先只选择 `username` 类型，看到下一条用户名提示后，再输入个人主页 URL 的最后一段；不要输入显示名称或邮箱。
4. 登录方式直接回车选择 GitHub；身份方式再次回车选择 username；输入自己的 GitHub 用户名，核对显示的账号后输入 `1` 确认。
5. 本机分享页就绪后，用手机流量扫描二维码并登录同一个获准 GitHub 账号。

DSH 终端可以最小化，但不能关闭或按 `Ctrl+C`。网关不会启动、停止、重启或修改 DSH。源码目录缺少依赖时，交互向导会询问是否按锁文件安装；自动化部署必须显式加 `-InstallDependencies`，不会静默下载依赖。

首次安装成功后，运行 Setup 的 PowerShell 和本机引导页标签都可以关闭；网关由 Windows 登录计划任务在后台运行。日常不要重复运行 Setup，只需运行 `Open-NgrokGatewayPage.ps1`；只有承载 `pnpm dsh web` 的 DSH 终端必须持续运行。

日常只需：

```powershell
.\scripts\Open-NgrokGatewayPage.ps1       # 打开状态/分享页
.\scripts\Get-NgrokGatewayStatus.ps1      # 查看脱敏状态
.\scripts\Setup-NgrokGateway.ps1 -ForceReconfigure # 更换唯一允许账号
.\scripts\Stop-NgrokGateway.ps1           # 停止远程入口，不停止 DSH
```

准备做“从零重装”验收时先运行只读清单 `.\scripts\Get-CleanInstallRehearsalReadiness.ps1`；它只在所有固定目标、3080 回环和私有 ACL 都可核实时允许进入人工审批，不会自行清配置。

完整步骤见 [普通用户指南](docs/USER_GUIDE.md)，错误提示和恢复方法见 [故障排查](docs/TROUBLESHOOTING.md)。第一版权威范围、当前基线和后续路线见 [第一版产品化实施方案](docs/RELEASE_V1_PLAN.md)。

## 文档

- [架构](docs/ARCHITECTURE.md)
- [威胁模型](docs/THREAT_MODEL.md)
- [兼容性清单](docs/COMPATIBILITY.md)
- [手机与平板实机验收](docs/MOBILE_ACCEPTANCE.md)
- [决策记录](docs/DECISIONS.md)
- [项目状态](docs/PROJECT_STATUS.md)
- [第一版产品化实施方案与后续路线](docs/RELEASE_V1_PLAN.md)
- [Cloudflare 参考部署](docs/DEPLOYMENT_CLOUDFLARE.md)
- [本机公网 IP + mTLS 部署](docs/DEPLOYMENT_DIRECT_IP.md)
- [ngrok 第一版安装、分享与手机验证](docs/DEPLOYMENT_NGROK_SMOKE.md)
- [普通用户指南](docs/USER_GUIDE.md)
- [故障排查](docs/TROUBLESHOOTING.md)
- [普通用户全新安装演练计划](docs/CLEAN_INSTALL_REHEARSAL.md)
- [第一版完成性审计](docs/V1_COMPLETION_AUDIT.md)
- [运行、开机恢复与故障处理](docs/OPERATIONS.md)
- [本机公网入口就绪检查](docs/LOCAL_NETWORK_READINESS.md)
- [测试与验证](docs/TESTING.md)

## 许可证

本项目采用 [MIT License](LICENSE)。
