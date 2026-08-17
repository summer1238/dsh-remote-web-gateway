简体中文 | [English](README_EN.md)

# DSH Remote Web Gateway

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%5E22.19%20%7C%7C%20%3E%3D24-339933)](https://nodejs.org/)
[![Host](https://img.shields.io/badge/Host-Windows%20x64-0078D4)](docs/COMPATIBILITY.md)
[![Version](https://img.shields.io/badge/version-v0.1.0--rc-informational)](#)

![Hero](docs/assets/首页Hero图中文.png)

> 📱 在手机上安全地继续 DeepSeek Harness

无需安装 App、无需公网 IP、无需路由器端口映射。Windows 电脑保持运行，用手机或平板浏览器扫码并完成 GitHub OAuth 身份认证，即可访问电脑上正在运行的 DeepSeek Harness Web UI。

DSH Remote Web Gateway **不 Fork DeepSeek Harness，也不重新实现 DSH UI**，而是在认证完成后透明代理原有的 Web UI、HTTP API 与实时通信（WebSocket / SSE），并支持上传与下载。远程端使用的，始终是电脑上正在运行的那套原生 DSH。

> ⭐ 如果这个项目对你有帮助，欢迎点亮右上角的 **Star**，让更多需要它的人看到。

## ✨ 核心亮点

- **📱 手机零安装** — 手机和平板直接用现代浏览器访问，无需安装 App、VPN 或证书。
- **🔐 GitHub OAuth 身份认证** — 公网 URL 本身不等于拥有访问权限。只有你在本机明确配置的那个 GitHub（或 Microsoft）身份才能进入，其他人一律被拒绝。
- **🌐 无公网 IP / 无端口映射** — 电脑主动向 ngrok 建立出站隧道，不开放任何入站端口。
- **🖥️ 原生 DSH Web UI** — 不复制 UI、不维护第二套移动端、不裁剪 DSH 功能，Workspace / Session 体验尽可能与电脑端一致。
- **🔒 Loopback 安全边界** — 网关与 DSH 都只监听 `127.0.0.1`，本地 DSH 不绑定 `0.0.0.0`。
- **⚙️ 后台运行与自动恢复** — 通过 Windows 登录计划任务在后台运行，网关/ngrok 异常时自动恢复；它只管理网关与隧道，不替你启动、停止或重启 DSH。

## 📱 手机与平板体验

![手机与平板效果](docs/assets/手机平板效果图.png)

在手机或平板浏览器中直接使用原始 DSH Web UI——Workspace、Session、模型、工具授权、插件与设置都与电脑端一致，无需额外 App。

> 部分窄屏下的字体与控件密度仍在持续优化，详见[兼容性清单](docs/COMPATIBILITY.md)。

## 🚀 快速开始

### 1. 环境要求

- Windows x64 电脑（宿主）
- DeepSeek Harness 已安装，并能通过 `http://127.0.0.1:3080/` 打开
- Node.js `^22.19` 或 `>=24`
- pnpm `11.19.0`
- 一个 ngrok 账号（仅电脑主人需要）
- 一个 GitHub 账号（用于登录，也可使用 Microsoft）

### 2. 获取代码

```powershell
git clone https://github.com/summer1238/dsh-remote-web-gateway.git
cd dsh-remote-web-gateway
```

### 3. 启动 DeepSeek Harness

在 **DSH 项目目录**另开一个终端，并保持它运行：

```powershell
pnpm dsh web
```

### 4. 首次设置

在本项目目录运行统一向导：

```powershell
.\scripts\Setup-NgrokGateway.ps1
```

按向导完成 ngrok 配置与唯一允许身份设置；脚本会安装签名校验过的 ngrok、按锁文件安装依赖并构建。

### 5. 手机扫码

设置完成后，本机分享页会显示二维码。手机/平板关闭 Wi-Fi、使用移动网络扫码。

### 6. 登录

完成 GitHub OAuth 登录，即可进入完整的 DSH Web UI。

> 完整的分步说明、日常操作与边界见[用户指南](docs/USER_GUIDE.md)。

## 🔐 手机访问流程

![手机访问流程](docs/assets/手机访问流程图.png)

正常路径：

```text
电脑显示二维码
  ↓
手机扫码
  ↓
ngrok 免费版首次提示页（可能出现）→ 点击 Visit Site
  ↓
GitHub OAuth 登录
  ↓
GitHub Device Verification（可能出现）
  ↓
认证成功
  ↓
DeepSeek Harness 自身首次提示（可能出现）
  ↓
进入完整 DSH Web UI
```

**关于 ngrok 提示页**：使用 ngrok 免费端点时，浏览器首次访问可能看到 ngrok 自己的安全/防滥用提示页，点击 `Visit Site` 继续即可。该页面由 ngrok 提供，不是本项目的错误页。

**关于 GitHub Device Verification**：在新浏览器或 GitHub 判定为未识别设备时，GitHub **可能**要求设备验证。这属于 GitHub 自身的账号安全机制。本项目不读取你的邮箱与验证码，也不保存 GitHub 密码。

## 🧭 工作原理

![架构](docs/assets/架构与安全边界图.png)

```text
Phone / Tablet Browser
  ↓ HTTPS
ngrok HTTPS 边缘 + GitHub / Microsoft OAuth
  ↓ 出站加密隧道
DSH Remote Web Gateway  127.0.0.1:8787
  ↓
DeepSeek Harness Web    127.0.0.1:3080
```

网关与 DSH 都只监听回环地址，电脑端没有任何公网入站端口。认证通过后，网关把经过校验的请求透明转发到本地 DSH。

## 🔐 安全设计

- **GitHub / Microsoft OAuth 身份认证**：由 ngrok 托管 OAuth，网关侧再做机器凭据二次校验。
- **仅允许明确配置的单一身份**：精确到邮箱或 GitHub 不可变数字 ID，不是“任意登录”。
- **HTTPS 加密访问**：公网全程走 HTTPS（TLS 加密连接）。注：这是传输层加密，TLS 在 ngrok 边缘终结，本项目不声称应用层端到端加密。
- **无需公网端口转发**：电脑主动出站连接，不开放入站端口。
- **DSH 默认保持 loopback**：本地 DSH 只监听 `127.0.0.1`，不绑定 `0.0.0.0`。
- **网关同源保护**：Host / Origin / Fetch Metadata 校验、身份头清理、安全响应头。
- **二维码不含任何凭据**：只编码公网访问 URL，不含 GitHub 密码、OAuth 凭据、Cookie、ngrok token 或其他机密。

详细安全模型见 [Threat Model](docs/THREAT_MODEL.md)。

## 🐢 性能说明

远程访问的完整链路是「手机浏览器 → 移动网络 → ngrok 边缘 → 隧道 → 电脑网络 → 网关 → DeepSeek Harness」。首次进入 DSH 可能较慢，切换大型 Session 可能等待，远程普遍比 localhost 更容易感知延迟；具体受手机网络、电脑网络、隧道延迟、DSH 自身加载行为和 Session 数据量等因素共同影响。网关本身是透明代理，不主动把慢归因于某一环节。

## 🖥️ 支持平台

| 角色 | 平台 | 状态 |
|---|---|---|
| 宿主 | Windows x64 | ✅ 已测试 |
| 远程客户端 | 现代 Chromium / Safari 系浏览器（桌面 / 手机 / 平板） | ✅ 浏览器访问 |

> 移动端实机验收仍在补录：Android 已实机完成登录与根页面，iPhone / iPad 尚未逐项验收。详见[兼容性清单](docs/COMPATIBILITY.md)。

## ⚠️ 当前限制

- DeepSeek Harness 本身仍在快速迭代（当前固定基线 `0.1.0-rc.5`），UI 兼容性取决于 DSH Web。
- 宿主目前仅支持 Windows x64。
- 公网访问体验依赖 ngrok；免费端的海外边缘对部分国内移动网络可能不稳定。
- 移动端部分窄屏下的显示体验仍在优化。
- 手机/平板的原生图片选择（相册/相机）目前是已知缺口，需要后续补丁。

## 🔧 常见问题

- **`ERR_NGROK_5504`**：OAuth 流程未在限定时间内完成，从分享页当前地址重新发起登录即可。
- **二维码扫码打不开**：确认本机 `http://127.0.0.1:3080/` 可打开，且分享页状态全部就绪。
- **GitHub 登录后被拒绝**：登录账号与唯一允许身份不一致，用 `-ForceReconfigure` 更换。
- **DSH 本地未运行**：承载 `pnpm dsh web` 的终端被关闭，重新启动并保持运行。
- **Gateway / Tunnel 未就绪**：先运行 `.\scripts\Get-NgrokGatewayStatus.ps1` 查看脱敏状态。

完整排查见 [Troubleshooting](docs/TROUBLESHOOTING.md)。

## 📚 文档

- [用户指南](docs/USER_GUIDE.md) — 首次配置、扫码、日常操作
- [架构](docs/ARCHITECTURE.md) — 数据路径、透明代理与同源边界
- [威胁模型](docs/THREAT_MODEL.md) — 安全模型与剩余风险
- [故障排查](docs/TROUBLESHOOTING.md) — 按症状恢复
- [兼容性清单](docs/COMPATIBILITY.md) — 浏览器与实机矩阵
- [运行与运维](docs/OPERATIONS.md) — 开机恢复、日志、停止与卸载
- [测试与验证](docs/TESTING.md) — 自动化覆盖与结果
- [项目状态](docs/PROJECT_STATUS.md) — 当前基线
- [第一版实施方案与路线](docs/RELEASE_V1_PLAN.md) — 范围与后续路线

## 🗺️ Roadmap

- 完成 iPhone / iPad Safari 的逐项实机验收。
- 应用并验证移动端图片选择补丁。
- 优化移动端窄屏体验（非阻断项）。
- 第一版稳定后评估 Cloudflare Named Tunnel + Access 正式路线。

详见 [第一版实施方案](docs/RELEASE_V1_PLAN.md)。

## 🤝 参与贡献

欢迎提 Issue 与 PR。请先阅读 [CONTRIBUTING.md](CONTRIBUTING.md)；安全问题请走 [SECURITY.md](SECURITY.md)，不要直接公开。

## 👥 社区交流

有问题或想交流使用经验？欢迎加入微信群：

<img src="docs/assets/2facc7f9661f2da97dcff7d8e5270d26.png" alt="加入微信群" width="200">

## 🙏 致谢

- DeepSeek Harness — 被代理的原生 Web UI
- [ngrok](https://ngrok.com/) — 公网 HTTPS / OAuth / 隧道
- [GitHub](https://github.com/) — OAuth 身份提供方与代码托管

## 📄 许可证

[MIT License](LICENSE) © 2026 summer1238

## ⚠️ 免责声明

本项目是社区开源项目，与 DeepSeek 官方无隶属或官方背书关系。“DeepSeek Harness”及相关名称归其各自权利方所有。
