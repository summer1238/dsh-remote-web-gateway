# 故障排查

先运行以下只读命令：

```powershell
.\scripts\Get-NgrokGatewayStatus.ps1
```

状态输出是脱敏的。提交问题时可以提供状态布尔值、错误文字、发生时间和设备/浏览器版本，不要提供 Authtoken、Cookie、Authorization、真实邮箱、provider user ID、完整公网地址或 DSH 对话内容。

## `127.0.0.1:3080` 无法访问 / 页面提示等待 DSH

原因通常是承载 `pnpm dsh web` 的终端被关闭、按了 `Ctrl+C`，或 IDE 退出后终止了内置终端。

在独立终端重新运行 DSH，确认电脑本机先能打开 3080。不要修改 DSH 为 `0.0.0.0`，也不要让网关自动管理 DSH。

## Node.js 版本不兼容

需要 `^22.19` 或 `>=24`。安装兼容版本，或给 Setup 传入明确路径：

```powershell
.\scripts\Setup-NgrokGateway.ps1 -NodeExecutable 'C:\path\to\node.exe'
```

## `pnpm is required` 或项目依赖缺失

先安装 `package.json` 声明的 pnpm 版本。需要明确路径时使用 `-PnpmExecutable`。交互 Setup 会询问是否执行锁文件安装；非交互路径必须显式授权：

```powershell
.\scripts\Setup-NgrokGateway.ps1 -InstallDependencies
```

脚本只接受安装后确实存在的运行依赖；安装失败或依赖仍不完整时不会继续注册入口。

## ngrok 缺失或签名验证失败

重新运行 Setup 并确认安装，或显式执行：

```powershell
.\scripts\Setup-NgrokGateway.ps1 -InstallNgrok
```

脚本只使用固定官方 HTTPS Windows x64 包，并校验 Authenticode 发布者和 v3。不要下载来历不明的 `ngrok.exe`，也不要关闭验签。

## 提示 ngrok 尚未配置 Authtoken

只有电脑主人需要 ngrok 账号。登录 ngrok 控制台的 **Your Authtoken**，复制后按 Setup 显示的四行隐藏输入命令操作：先运行带 `Read-Host ... -AsSecureString` 的第一行，看到粘贴提示后才输入 token；不要用 token 替换引号中的提示文字。保存成功后重新运行 Setup。项目不会把 token 保存到仓库或二维码；若 token 曾出现在聊天、截图或 PowerShell 命令历史中，应立即在 ngrok 控制台重置后再继续。

## 手机无法打开公网地址

依次确认：

1. 本机 3080 可打开；
2. `Get-NgrokGatewayStatus.ps1` 显示 DSH、gateway、ngrok、tunnel 和 share 均就绪；
3. 手机输入的是分享页当前二维码/URL，而不是旧的开发端点；
4. 切换一次移动网络或浏览器，排除缓存和运营商海外链路问题。

国内移动网络对 ngrok 海外边缘可能不稳定。此时不能靠裸露公网 IP/端口降级，也不要求用户安装“梯子”；记录运营商、时间和错误后换另一条合规网络做对照。

### iPhone/iPad 扫不到二维码

先使用系统“相机”并保持二维码完整显示在取景框内，或从控制中心打开“扫码器”，再点系统显示的链接；这是 Apple 官方支持的两种入口。仍不能识别时，可在电脑分享页复制当前 HTTPS 地址，通过自己的安全方式发送到设备后用 Safari 打开；不要截图分享 Authtoken 或 ngrok Traffic Policy 页面。iPhone 和 iPad 只运行 Safari 客户端，不应尝试执行本项目的 Windows PowerShell 安装命令。

## `ERR_NGROK_5504`

认证流程没有在限定时间内完成。从分享页的当前地址重新开始完整登录，避免在 GitHub 授权页长时间停留。若反复出现且本机状态健康，按国际链路或 ngrok 身份服务问题记录，不要重复修改网关安全策略。

## `ERR_NGROK_6024` / 首次访问显示 Forbidden

这是 ngrok 免费版给新浏览器的一次性安全提示，发生在 GitHub OAuth 之前，不表示 GitHub 身份不匹配或网关鉴权失败。页面有 `Visit Site`/“继续访问”时点击一次；微信等内置浏览器若只显示 `Forbidden` 或没有继续按钮，使用右上角“在浏览器打开”，或改用系统相机扫码并在 Chrome、Edge、Safari 中打开。不要通过关闭 OAuth 或公开 3080 来绕过提示。ngrok 官方说明见 [ERR_NGROK_6024](https://ngrok.com/docs/errors/err_ngrok_6024)。

## 登录后返回 403

通常是登录的 GitHub/Microsoft 账号与唯一允许身份不一致。先确认手机登录账号；需要更换允许账号时在电脑运行：

```powershell
.\scripts\Setup-NgrokGateway.ps1 -ForceReconfigure
```

不要把身份白名单改为任意用户，也不要把 GitHub 密码交给别人。

## `GitHub identity mode must be 1/username...`

这是把 GitHub 用户名提前输入到了“选择身份类型”的提示中。重新运行 Setup：登录方式提示直接回车；看到 `GitHub identity step 1/2` 时再次直接回车；只有出现 `GitHub identity step 2/2` 后才输入用户名。用户名是个人主页 `https://github.com/<username>` 的最后一段，不是显示名称或邮箱。

## 两台设备没有重新登录 / 是否绕过鉴权

浏览器仍持有有效 ngrok OAuth 会话时，不重复显示登录页是正常行为，不代表绕过鉴权。多设备不会互相挤出。当前设备结束会话可访问公网地址下的 `/ngrok/logout`；停止网关会立即关闭所有远程入口。

无法接触某台已登录设备时，电脑主人登录 ngrok Dashboard，进入 **Traffic Policy → Identities**，定位该获准身份并执行撤销。ngrok 官方说明 Dashboard 撤销会立即使该用户的全部 sessions 失效，之后仍可使用获准身份重新登录；该功能适用于所有计划。第一版不要求把 ngrok API token 交给本项目，也不在分享页添加高权限“踢设备”按钮。

## 二维码泄露了怎么办

二维码不是凭据，只包含当前 HTTPS 地址，未获准身份仍会被拒绝。若不再希望任何远程访问，立即运行：

```powershell
.\scripts\Stop-NgrokGateway.ps1
```

如需更换获准身份，再使用 `-ForceReconfigure`。不要公开长期分享页截图，避免不必要地暴露端点地址。

## 切换 Workspace/Session 时出现 `/api/session.history` 503

记录发生到分钟的时间、Workspace/Session 操作、立即重试结果，以及同一时刻电脑端是否正常。新版网关只记录脱敏的 API path 和上游状态：如果本机日志出现上游 503，范围偏向 DSH；若上游为 200 而手机仍报 503，范围偏向 ngrok/网络。不要提交请求体、对话内容或带查询字符串的完整 URL。

## 手机窄屏文字堆叠或控件拥挤

当前手机和平板反馈确认这属于体验问题，主要功能可完成。第一版不在网关层改写 DSH HTML/CSS；后续优先使用版本固定的独立兼容插件或最小可回滚补丁。若出现控件不可见、不可点击、软键盘完全遮挡等真正阻断，请附设备型号、系统、浏览器版本、方向和脱敏截图，按功能缺陷处理。

## 本机分享页不是 8790

8790 被占用时，页面会自动选择后续空闲回环端口。不要写死端口，运行：

```powershell
.\scripts\Open-NgrokGatewayPage.ps1
```

它会读取当前状态并打开正确地址。

## `.private` ACL 错误

这是安全失败保护。不要给 `Everyone`/`Users` 放权，也不要删除真实身份配置来“试一下”。先按 [运行与故障处理](OPERATIONS.md) 的定点恢复流程核对固定目录；任何真实 ACL 修复都应由电脑主人明确批准，并且只处理本项目 `.private`。

## 停止、卸载与重新安装

停止入口不影响 DSH：

```powershell
.\scripts\Stop-NgrokGateway.ps1
```

卸载网关任务和私有配置：

```powershell
.\scripts\Uninstall-NgrokGatewayAutostart.ps1 -StopRuntime
```

这不会删除 DSH 或 ngrok 用户级 Authtoken。若要模拟全新用户，必须先备份并精确列出将移走的网关目录、任务和 ngrok 用户配置，再在维护窗口执行；不能直接递归删除用户目录或 DSH 数据。
