# Changelog

This project uses a fixed, human-readable release-notes format. Every GitHub
Release body and every user-facing update note follows the same sections,
written from what the user will NOTICE — never a raw commit log. The technical
commit history stays in git; the changelog is for people.

## Format (copy this block for every release)

```text
## v0.x.y

✨ 新功能
- ...

🔐 安全
- ...

📱 移动端
- ...

🐛 修复
- ...

⚙️ 其它
- ...
```

Rules:

- Only shipped, user-perceivable changes belong in the notes; drop empty
  sections rather than leaving them blank.
- 🔐 安全 entries come first whenever present — security fixes are never
  blocked by missing notes (the updater offers them regardless).
- The updater renders the release body as SANITIZED PLAIN TEXT (HTML is
  stripped host-side; the settings UI uses React text interpolation).

## Version history

## Unreleased

The V2 release candidate (RC) line. The first public npm release is planned as
`0.2.0-rc.2`; nothing below has been published to npm yet.

✨ 新功能
- DSH 原生插件：`dsh plugin --profile web add dsh-remote-web-gateway` 一条命令安装，设置页内开启
- 手机 / 平板浏览器直接访问电脑上的 DeepSeek Harness，无需安装 App
- Cloudflare Quick Tunnel 一键开启公网访问，无需公网 IP / 路由器端口映射 / VPS
- QR 码 / 8 位配对码安全配对（同一张一次性 Pairing Ticket 的两种输入）
- 独立设备授权：每台设备自己的 Device Session，可逐台或全部撤销
- 可选 GitHub Device Flow 身份认证（绑定后可用 GitHub 登录配对）
- 自动检查更新（默认约 24 小时一次）与「立即更新」；更新说明随版本展示
- 下载网络 / 下载源设置：自动（系统 / 环境代理 / 直连）、仅官方源、备用镜像

🔐 安全
- 公网地址本身不授予访问权限；只有一次性配对凭据 / 已绑定 GitHub 身份才能换取设备会话
- 一次性配对凭证 5 分钟有效、单次使用；QR 与 8 位码共享同一张 Ticket，任一种使用后整体作废
- 设备会话可逐个或全部撤销；撤销持久化且立即生效
- 管理操作（开启/停止、撤销、更新、GitHub 绑定）仅限本机设置页，公网不可达
- 配对二维码只在 Cloudflare Edge 确认隧道可访问（Tunnel Ready）之后才显示，避免首次扫码 1033
- cloudflared 二进制固定版本 + 官方 SHA-256 校验，每次启动复验；损坏缓存自动丢弃重下
- PATH 中的 cloudflared 必须通过 Authenticode（Cloudflare 签名）才执行，否则回退受管固定版本
- 备用下载镜像只是传输路径：镜像下载的文件同样执行固定版本 / SHA-256 / 签名验证，不降低任何验证标准
- GitHub 令牌仅存在于内存，身份查询后立即丢弃，绝不落盘
- 配对凭证状态由插件端权威管理：已使用 / 过期后不再显示 QR / 配对码 / 倒计时

📱 移动端
- Phone 专用轻量界面（侧边抽屉 + 悬浮按钮 + 触控优化），只对明确手机启用
- 平板（含 iPad）与桌面使用 DSH 原生界面；识别规则 100% 同步、首帧确定、会话内不翻转
- Android 手机界面已真机视觉验收；iPhone / iPad / 桌面视觉矩阵待人工验收

🐛 修复
- 修正配对文案：二维码是一次性配对凭据，公网地址本身不授予访问权限
- 修复设置页重挂载自动生成新配对凭证的问题（凭证只在用户点击「生成新的配对码」或停止后重新开启时更换）
- 修复首次扫码偶发 Cloudflare 1033：二维码改为在 Tunnel Ready 后才显示

⚙️ 其它
- ngrok 不再是默认路径；默认路径为 Cloudflare Quick Tunnel（V1 ngrok 内容标记为 Legacy）
- 发布产物为单一自包含 npm 包（核心库随包分发，无 file:/workspace: 依赖）
- 已内置项目官方 GitHub OAuth App public Client ID；真实 Device Flow 实机验证通过（绑定/公网登录/会话撤销）
- 移除 V1 遗留的 ngrok 生命周期脚本、部署模板与旧资产（相关文档保留为 Legacy 历史记录）
