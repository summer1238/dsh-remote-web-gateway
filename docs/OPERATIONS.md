# 运行与维护（V2）

V2 是 DSH 原生插件：安装、开启/停止、撤销、更新都在 **DSH 设置页 → 远程控制** 完成。本文只涉及插件自身的运行态、数据目录与恢复，不涉及 DSH 本身的运维。

## 正常运行

- 保持 DSH Web 运行（`dsh web`，前台终端可以最小化但不能关闭）。
- 远程控制默认关闭；只有你在设置页点击「开启远程控制」才会启动 Tunnel。
- 开启后：下载/校验 cloudflared → 建立 Quick Tunnel → 等待 Ready → 显示二维码与配对码。
- 停止：设置页「停止远程控制」→ 隧道停止、地址失效、当前配对凭证作废。
- 重新开启会得到新的公网地址与新的初始配对码。

## 状态与数据目录

插件状态位于 DSH_HOME 下（Windows 默认 `%USERPROFILE%\.dsh\plugins\dsh-remote-web-gateway\`）：

| 路径 | 内容 | 注意 |
|---|---|---|
| `state/devices.json` | 设备会话（只存 SHA-256 摘要） | 损坏时插件 fail-closed（`startup-failed`），不会静默清空 |
| `state/github-auth.json` | 绑定的 GitHub 身份（不可变数字 ID） | 绝不包含令牌 |
| `state/update-state.json` | 最近检查时间 + 最近看到版本 | 无任何密钥 |
| `state/network-config.json` | 下载网络/下载源设置 | 自定义代理不含账号密码 |
| `bin/cache/` | 受管 cloudflared 二进制缓存 | 每次启动复验固定 SHA-256；损坏自动删除重下 |

Windows 上插件目录 ACL 被限制为当前用户 + SYSTEM（关闭继承）。

## 日志

- 插件日志走 DSH 的本地日志（结构化最小日志：事件名 + 去 query 的 path + 状态码；**不记录** Cookie、Authorization、配对码、GitHub 令牌、请求体、DSH 内容）。
- 下载器本地诊断通过 `cloudflared_download_diagnostic` 事件记录（不包含凭据或一次性 URL）。
- 需要提交问题时，只提供稳定错误码与脱敏信息，不要粘贴完整日志中的敏感字段。

## 更新

- 自动检查更新默认开启（频率最多约 24 小时一次）；设置页「插件更新」可手动检查。
- 只有你点「立即更新」才会安装（调用 DSH 官方 `dsh plugin update` 并复验版本）。
- 安装后需要**重启 DSH Web** 生效；插件不会自动重启 DSH，也不会后台静默更新。
- 更新失败不影响当前版本继续运行。

## 故障恢复

- 隧道启动失败：查看设置页「诊断信息」中的稳定错误码，按 [TROUBLESHOOTING.md](TROUBLESHOOTING.md) 处理；重试即可，无需删除任何数据。
- 状态文件损坏：插件会报告 `startup-failed`；先备份损坏文件再决定是否清除（清除会丢失已授权设备列表，需要重新配对）。
- 崩溃后恢复：重新开启远程控制即可；崩溃时会先关闭公网来源，不会残留旧地址。

## 孤儿进程判断（只读）

停止远程控制后，用只读命令检查是否残留 cloudflared：

```powershell
Get-Process cloudflared -ErrorAction SilentlyContinue | Select-Object Id, StartTime, Path
```

正常停止不会留下孤儿；若发现残留且确认属于本插件，先记录启动时间与路径，再决定处理方式；不要凭猜测结束不明进程。

## Legacy V1

V1（ngrok + Windows 登录任务监督器）的运行/运维手册已归档为 Legacy，见被标记的 V1 文档；V2 不再默认使用 ngrok。
