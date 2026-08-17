# 普通用户指南（Windows 第一版）

本指南面向电脑主人。第一版使用 **ngrok HTTPS/OAuth + 本机回环网关**，不需要域名、备案、路由器端口映射或手机 App。手机和平板只需浏览器；只有电脑主人需要配置 ngrok 账号。

第一版的**网关宿主安装只支持 Windows x64**：下面的 PowerShell、计划任务和 Authenticode 流程不能直接用于 macOS。Android、iPhone 和 iPad 都可以作为远程浏览器客户端；Apple 设备不需要在本机运行网关，也不需要安装 ngrok。

## 一、开始前准备

- DSH 可以通过 `http://127.0.0.1:3080/` 在电脑浏览器打开；
- Node.js 版本为 `^22.19` 或 `>=24`；
- `pnpm` 版本与 `package.json` 声明的 `11.19.0` 一致；
- 电脑主人有自己的 ngrok 账号和 GitHub 账号；
- 本项目放在仅电脑主人可写的本地目录中。

本项目当前以源码目录方式交付，还不是双击式安装包。Setup 可以按锁文件安装项目依赖和安装经过签名校验的 Windows x64 ngrok，但不会替用户安装 Node.js/pnpm、注册外部账号或接受平台条款。

## 二、保持 DSH 运行

在 DSH 项目目录打开独立 PowerShell 或 Windows Terminal，然后启动 DSH：

```powershell
pnpm dsh web
```

确认电脑浏览器能打开 `http://127.0.0.1:3080/`。这个终端可以最小化，但不能关闭或按 `Ctrl+C`；如果使用 IDE 内置终端，关闭 IDE 也可能结束 DSH。网关只等待 3080，不会代替用户管理 DSH。

## 三、运行首次设置

在网关项目目录另开一个普通 PowerShell（通常不需要管理员权限）：

```powershell
.\scripts\Setup-NgrokGateway.ps1
```

向导按以下顺序失败关闭地检查环境：Windows、兼容 Node、DSH 回环地址、ngrok 文件签名和版本、ngrok Authtoken、项目依赖/构建、唯一允许身份、私有目录 ACL、当前用户 Limited 登录任务和运行状态。

常见交互：

1. 缺少 ngrok：输入 `1` 或 `yes`，允许从固定官方 HTTPS 地址下载；脚本在执行前校验 Authenticode 发布者和 v3 版本。
2. 尚未配置 Authtoken：注册/登录 ngrok 后，在 **Your Authtoken** 页面复制 token。脚本会显示四行隐藏输入命令：必须先运行第一行，等终端出现粘贴提示后再粘贴 token；不要把 token 放进引号中的提示文字。ngrok 报告保存成功后重新运行 Setup。不要把 token 发给任何人或粘贴到项目文件、引导页或问题反馈中。
3. 缺少项目依赖：输入 `1` 或 `yes`，只执行 `pnpm install --frozen-lockfile`。非交互运行必须显式使用 `-InstallDependencies`。
4. 登录方式：直接回车选择推荐的 GitHub。
5. GitHub 身份分为两个独立提示：
   - 看到 `GitHub identity step 1/2` 时，只选择身份类型，直接回车选择推荐的 `username`；此时**不要输入用户名**；
   - 直到看到 `GitHub identity step 2/2` 后，才输入自己的 GitHub 用户名。用户名以个人主页 `https://github.com/<username>` 最后一段为准，不是头像旁的显示名称，也不是邮箱。例如个人主页为 `https://github.com/octocat`，应输入 `octocat`。
6. 核对脚本显示的账号；只有确认正确时输入 `1` 或 `yes`。最终保存的是不可变数字 ID，不依赖公开邮箱。

如电脑上的 Node/pnpm 不在 PATH，可明确指定：

```powershell
.\scripts\Setup-NgrokGateway.ps1 `
  -NodeExecutable 'C:\path\to\node.exe' `
  -PnpmExecutable 'C:\path\to\pnpm.cmd'
```

## 四、扫码连接

Setup 全部成功后会打开本机分享页，默认从 `http://127.0.0.1:8790/` 开始；如果端口占用，脚本只在回环地址自动选择后续端口。

1. 页面必须显示“可以扫码”或等价的全部就绪状态；
2. 手机/平板关闭 Wi-Fi、使用移动网络，以证明不依赖家庭局域网；
3. 按对应平台打开二维码：
   - Android：使用系统相机或二维码扫描入口，在常用浏览器打开 HTTPS 链接；正式验收记录浏览器名称和版本；
   - iPhone：打开系统“相机”或控制中心“扫码器”，对准电脑上的二维码，点出现的链接并用 Safari 打开；
   - iPad：使用系统“相机”或控制中心“扫码器”扫描，点链接并用 Safari 打开。Apple 官方也将这两种方式列为 iPhone/iPad 的标准扫码入口；
4. 完成 ngrok/GitHub 登录；三类设备使用同一认证流程，不注册 ngrok、不安装 VPN 或证书；
5. 登录账号必须是 Setup 中确认的同一 GitHub 账号；
6. 进入 DSH 后可继续使用原有 Workspace、Session、模型、推理强度、消息、工具授权、设置和插件能力。

ngrok 免费版可能在新浏览器第一次访问时先显示 `ERR_NGROK_6024` 安全提示，这发生在 GitHub 登录之前，不是账号被拒绝。页面有 `Visit Site`/“继续访问”时点击一次；微信等内置浏览器如果只显示 `Forbidden` 或没有继续按钮，请使用右上角“在浏览器打开”，或改用系统相机扫码并在 Chrome、Edge、Safari 中打开。普通浏览器因保留了旧 ngrok 会话而直接进入 DSH，也不代表绕过鉴权。

二维码只包含公网 HTTPS 地址，不包含密码、Authtoken 或登录凭据。知道地址的人仍需通过精确 OAuth 身份校验。

Apple 设备下载 Session 后，可从 Safari 地址栏附近的下载按钮或“文件”App 的 Downloads/下载项目目录查找文件。iPhone 与 iPad 操作相似，但正式验收必须分别记录，不能用 iPhone 结果代替 iPad。Apple 官方参考：[扫描二维码](https://support.apple.com/en-us/102680)、[查找 Safari 下载文件](https://support.apple.com/en-gb/102440)。

## 五、日常操作

首次安装完成后，运行 `Setup-NgrokGateway.ps1` 的 PowerShell 和浏览器中的本机引导页都可以关闭；它们不负责保活。网关由 Windows 登录计划任务隐藏运行，日常不要重复运行 Setup。只有承载 `pnpm dsh web` 的 DSH 终端必须保持运行，关闭该终端、按 `Ctrl+C` 或关闭承载它的 IDE 会让手机入口失去 DSH 上游。

打开或恢复本机分享页：

```powershell
.\scripts\Open-NgrokGatewayPage.ps1
```

查看脱敏状态：

```powershell
.\scripts\Get-NgrokGatewayStatus.ps1
```

更换唯一允许登录的账号：

```powershell
.\scripts\Setup-NgrokGateway.ps1 -ForceReconfigure
```

该操作会短暂重建远程入口并使现有远程连接断开，不停止或重启 DSH。分享页允许把 OAuth 空闲/最长登录时长设置在 1–168 小时之间；这不是网络连接永不掉线的承诺。

停止远程入口但保留 DSH：

```powershell
.\scripts\Stop-NgrokGateway.ps1
```

完全移除网关登录任务、私有身份配置和当前运行态：

```powershell
.\scripts\Uninstall-NgrokGatewayAutostart.ps1 -StopRuntime
```

卸载脚本不删除 DSH，也不删除 ngrok 保存在用户配置目录中的账号 Authtoken。删除项目目录或清理 ngrok 账号配置属于单独动作，不能把它们与网关卸载混为一谈。

## 六、可用性边界

- 电脑关机、休眠、注销、断网、DSH 终端退出或 ngrok 服务不可达时，手机入口不可用；
- 登录任务只在 Windows 用户登录后运行；
- 国内运营商访问海外 ngrok 边缘可能间歇失败，换海外网络成功并不能证明国内链路稳定；
- 多台设备可以使用同一个获准账号分别登录，不会设计成互相挤出；
- 临时借用别人的设备时优先使用无痕窗口，使用完访问公网地址下的 `/ngrok/logout` 并退出 GitHub；ngrok 官方确认该路径清除当前 ngrok session cookie；
- 无法接触那台设备时，电脑主人可在 ngrok Dashboard 的 **Traffic Policy → Identities** 找到该身份并撤销，官方说明该操作会立即使该用户的全部 ngrok sessions 失效；该能力适用于所有计划。第一版不在本机页面接入 ngrok API token，以免扩大秘密和控制面；
- 手机和平板已确认主要操作功能正常，窄屏字体、控件密度和堆叠属于后续体验优化；移动端原生图片选择入口仍需维护窗口补丁和实机复验。

出现错误时先看 [故障排查](TROUBLESHOOTING.md)，不要通过开放 `0.0.0.0:3080`、关闭 OAuth 或共享 Authtoken 来绕过问题。
