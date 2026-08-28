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

# npm Release Workflow

本文记录从发布前检查到 GitHub Release 的完整 npm 发布流程。流程已在 v0.2.1 实际成功发布中验证（npm `latest: 0.2.1`）。

## 1. 发布前检查

确认 Git 与版本状态：

```bash
git status                 # 工作树干净（无未提交修改）
git log --oneline -3       # main 已包含目标提交
git tag --list vX.Y.Z      # release tag 已创建
```

- package version 正确：`plugin/package.json` 与根 `package.json` 的 `version` 一致（v0.2.1 两处均为 `0.2.1`）；
- 版本收口（`x.y.z-rc.n` → `x.y.z`）与 CHANGELOG `[x.y.z]` 条目应在发布前完成（格式见 CHANGELOG.md）；
- 构建顺序：**先根 `pnpm run build`（→ `dist/`），再 `cd plugin && pnpm run build`**（`prebuild` 会先 `node scripts/vendor-core.mjs` 把根 `dist/` 拷入 `plugin/vendor/`，然后 tsc + tsdown 产出 `plugin/lib/`）；只 build 一端会导致 vendor 拷贝与内容不匹配，发布包必须两端都 build；
- release 分支：仓库约定每个稳定版从当前 `main` 顶部切出 `release/vX.Y.Z`（快照，与 main 同内容），打 tag 后推送；后续小修在 `maintenance/v1` 等维护分支上单独维护。

检查 npm 身份与当前 dist-tags：

```bash
npm whoami                                     # 当前登录的 npm 账号
npm view dsh-remote-web-gateway dist-tags --json   # 发布前 dist-tags 基线
```

- 发布前确认 `latest` 指向上一个稳定版（v0.2.1 发布前为 `0.2.0`），避免误覆盖或误发 pre-release。

## 2. npm Authentication

npm 使用 **Access Token** 发布（v0.2.1 实际流程）：

1. 打开 npm 网站 → 右上角头像 → **Settings → Access Tokens**；
2. 点击 **Generate New Token**；
3. 推荐 **Granular Access Token**：
   - Packages：选择 `dsh-remote-web-gateway`；
   - 权限：**Read and write**；
4. 需要勾选 **Enable: Bypass two-factor authentication (2FA)**（自动化/终端发布所需；若 npm 策略不允许，见 §6 注意事项）；
5. 生成 token 后：
   - **不要提交仓库**（token 是机密）；
   - **不要上传聊天记录 / 不要粘贴到 issue 或截图**；
6. 配置到本机 npm：

```bash
npm config set //registry.npmjs.org/:_authToken=<TOKEN>
```

7. 验证登录：

```bash
npm whoami
```

输出应为你的 npm 用户名；若报错或显示其他账号，先修正 token 再继续。

## 3. Publish

进入发布包根目录：

```bash
cd plugin/
```

执行：

```bash
npm publish --tag latest
```

- **必须显式 `--tag latest`**：不带 tag 时 npm 默认也是 `latest`，但显式声明可避免把 pre-release（如 `x.y.z-rc.1`）误挂到 `latest`；
- 发布前自动执行 `prepack` 脚本：`node scripts/verify-client-boundary.mjs`（校验 `lib/client.js` 能经 DSH 客户端模块表加载，PASS 才继续打包/发布）；
- 若 token 未启用 Bypass 2FA，发布时在 owner 终端交互式输入 OTP。

成功输出（v0.2.1 实测）：

```text
+ dsh-remote-web-gateway@0.2.1
```

## 4. 发布验证

```bash
npm view dsh-remote-web-gateway dist-tags --json
```

确认：

```json
{ "rc": "0.2.0-rc.2", "latest": "0.2.1" }
```

- `latest` 指向刚发布的最新稳定版本（v0.2.1 实测 `latest: 0.2.1`）；
- 未误发 pre-release：`latest` 绝不能是 `x.y.z-rc.*`；
- 如需查看全部已发布版本：`npm view dsh-remote-web-gateway versions --json`。

## 5. GitHub Release

1. Git tag 已在发布前创建并推送（`release/vX.Y.Z` 从 `main` 顶部切出，与 main 同内容）：

```bash
git checkout -b release/vX.Y.Z main
git tag -a vX.Y.Z -m "DSH Remote Web Gateway vX.Y.Z"
git push origin main release/vX.Y.Z vX.Y.Z
```

2. 创建 GitHub Release（tag `vX.Y.Z`，目标仓库 `summer1238/dsh-remote-web-gateway`）：

```bash
gh release create vX.Y.Z --repo summer1238/dsh-remote-web-gateway \
  --title "DSH Remote Web Gateway vX.Y.Z" \
  --notes "<CHANGELOG [x.y.z] 条目正文>"
```

3. 设置：**Latest release**（正式版本，不勾选 pre-release）；不上传附件；
4. 无 `gh` CLI 时可在 Web UI（`https://github.com/summer1238/dsh-remote-web-gateway/releases/new`）手动创建，选择 tag `vX.Y.Z`、标题 `DSH Remote Web Gateway vX.Y.Z`、正文同 CHANGELOG 条目。

> **实测经验（v0.2.2）**：
> - GitHub 直连不通（`dial tcp ...:443 connectex`）时，先设代理再跑 gh，代理端口以本机实际为准（Clash 默认 HTTP 7890）：
>   ```powershell
>   $env:HTTPS_PROXY="http://127.0.0.1:7890"
>   $env:HTTP_PROXY="http://127.0.0.1:7890"
>   ```
> - 本机无 winget/scoop/choco 时，gh 用官方 zip 装到 `%LOCALAPPDATA%\Programs\GitHubCLI\bin\gh.exe`（不要用 setx 改 PATH，避免截断），以绝对路径调用。
> - 设备登录流程：`gh auth login` 会先打印一次性码并提示 `Press Enter to open ...`；**按回车**让它自动开浏览器授权（不要手动开浏览器、不要把它输出的提示文字粘贴回终端）。授权后经 GitHub sudo 验证（2FA）即 `✓ Logged in as <user>`。

## 6. 注意事项

- **npm token 不进入 Git**：token、`.npmrc`、`.env` 一律不提交（仓库 `.gitignore` 已忽略 `.env`、`*.log` 等；发布时仍需自觉遵守）；
- **不提交 `.npmrc`**：`npm config set` 写入的是用户级配置（不在仓库内），仓库内不应出现含 token 的 `.npmrc`；
- **token 过期需要重新生成**：npm 支持为 token 设置自动过期；发布报 `ENEEDAUTH` / 401 时重新生成并重配（§2 步骤 6）；
- **npm 新策略可能影响 bypass 2FA token**：npm 对自动化 token 的 2FA 绕过策略可能收紧；若 Granular Token 无法启用 Bypass 2FA，发布需在 owner 终端交互式输入 OTP（不阻塞，仅流程变化）；
- 发布前确认版本号与 dist-tag 语义（`latest` = 稳定版，`rc` = 预发布）；
- 发布后 Updater 路径：存量用户 updater 以 npm `latest` 为版本来源、GitHub Release body 为更新说明（净化纯文本渲染）。
