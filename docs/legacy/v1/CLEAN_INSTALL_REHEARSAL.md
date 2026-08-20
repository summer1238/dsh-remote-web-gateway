> **⚠️ Legacy V1 文档**：V1（ngrok 路径）全新安装演练，仅作历史参考。V2 安装路径见 [USER_GUIDE](../../USER_GUIDE.md)。

# 普通用户全新安装演练计划

## 目的

在不删除、不修改、不停止 DSH 的前提下，把当前电脑上的**网关侧状态**安全备份并暂时移走，然后严格按照 [`USER_GUIDE.md`](../../USER_GUIDE.md) 以普通用户身份从零完成安装、扫码、日常操作、停止、卸载和恢复验证。

该演练是第一版最终安装验收，不是本轮文档更新的一部分。执行会暂时中断当前公网入口；开始前必须由电脑主人再次明确批准维护窗口和精确目标。

## 不在演练范围内

- `D:\dev\deepseek-harness` 源码、依赖、工作区、Session、凭据和 DSH home；
- 当前 `127.0.0.1:3080` DSH 进程；
- Windows 防火墙、路由器、公网 IP、域名或 Cloudflare；
- GitHub/ngrok 外部账号的删除或条款变更。

## 执行前门禁

先在网关项目目录运行只读清单：

```powershell
.\scripts\Get-CleanInstallRehearsalReadiness.ps1
```

需要交给自动化流程时可加 `-AsJson`。脚本只检查固定路径的存在性、`.private` ACL、计划任务、3080 HTTP/监听和建议备份位置，不读取配置文件内容，也不停止、移动、复制或创建任何目标。只有 `readOnly=true`、`requiresExplicitApproval=true` 且 `readyForMaintenanceApproval=true` 时，才可以把它的精确 `targets` 清单提交给电脑主人审批；任一项目无法查询都保持失败关闭。

1. 记录 DSH 3080 的 HTTP 可达性和 owning PID；全程只读核对，不能把 DSH 纳入停止命令。
2. 确认手机/平板暂时不能访问是可接受的，因为当前网关和 ngrok 会被停止。
3. 先完成 `pnpm run check`、PowerShell 解析、敏感信息扫描和文档链接检查。
4. 为敏感备份创建仅当前 Windows 用户和 SYSTEM 可读写的独立目录；不得把备份放进普通 `.tmp`、提交版本库或打印内容。
5. 记录当前网关任务是否存在和当前状态，但不输出允许身份、relay 凭据、Authtoken 或公网 URL。

## 只处理的网关目标

| 目标 | 处理方式 | 恢复方式 |
|---|---|---|
| Windows 任务 `DSH Remote Web Gateway` | 使用项目卸载脚本注销 | 由 Setup 按当前用户 Limited 权限重建 |
| `.private/ngrok-gateway.json` 和 `.private` ACL | 先复制到受保护备份，再由卸载流程移除配置；需要模拟首装时移走空目录 | 失败时原样恢复目录和 ACL |
| `.tmp/ngrok-supervisor`、`.tmp/ngrok-smoke` | 正常停止后只清理这些固定运行目录 | 不恢复陈旧 PID/relay 状态，Setup 重新生成 |
| `.tools/ngrok/ngrok.exe` | 为验证自动安装可暂时移到同一忽略目录下的备份名 | 下载/验签失败时原子移回 |
| `node_modules` 与 `dist` | 为验证缺失依赖和构建可暂时改名，不直接删除 | 安装/构建失败时改名恢复 |
| ngrok 用户配置中的 Authtoken | 只在受保护备份完成后暂时移走配置文件 | 失败时恢复；成功演练由电脑主人在本机重新配置 |

实际执行前必须重新解析这些路径为绝对路径并逐项展示。不得使用 `$HOME`、`~`、通配符或递归删除命令，也不得清理整个 `.tmp`，因为其中可能存在与本次网关运行无关的测试资料。

2026-08-17 在当前受限 Codex 上下文的真实只读试跑确认 DSH HTTP 正常且固定路径范围安全，但 TCP CIM 和 `.private` ACL/文件存在性无法核实，因此 `readyForMaintenanceApproval=false`。这是正确的权限失败保护；真正维护前必须由电脑主人自己的 PowerShell 上下文重新运行，不能把受限结果改写成通过。

## 演练步骤

### A. 可恢复清场

1. 运行 `Uninstall-NgrokGatewayAutostart.ps1 -StopRuntime`，确认只停止网关/ngrok；
2. 再次确认 3080 HTTP 正常且 DSH PID 未变；
3. 将上表中的敏感配置、ngrok 工具、依赖和构建产物分别备份/改名；
4. 确认任务、网关运行态、项目身份配置、项目 ngrok 文件和 ngrok Authtoken 都不再被 Setup 检测为已配置；
5. 保留完整恢复清单，尚未验收前不删除备份。

### B. 按用户文档首次安装

1. 从 README 的“五分钟开始”进入 [`USER_GUIDE.md`](../../USER_GUIDE.md)，不使用开发者记忆补步骤；
2. 验证缺少依赖时默认拒绝，用户确认后只执行锁文件安装并成功构建；
3. 验证缺少 ngrok 时只从固定官方 HTTPS 来源安装，签名者和 v3 检查通过；
4. 验证缺少 Authtoken 时错误提示、控制台图示和重新运行步骤足够明确；token 只能由电脑主人在本机输入；
5. 直接回车选择 GitHub + username，输入账号、核对结果并用 `1` 确认；
6. 验证 `.private` ACL、Limited 登录任务、回环监听、OAuth 精确身份规则、分享页和二维码；
7. 手机使用移动网络扫码，验证获准账号成功、未授权账号被拒绝，并做一次 Workspace/Session/消息操作。

### C. 生命周期和故障提示

1. 关闭再打开分享页，确认端口不应被写死；
2. 使用临时回环监听占用首选分享端口，确认自动回退且不开放非回环端口；
3. 停止网关，确认远程入口失效但 3080 和 DSH PID 不变；
4. 恢复网关并确认二维码与当前入口一致；
5. 更换一次允许身份到测试账号或原账号，确认必须在 PowerShell 明确核对；
6. 执行完全卸载并重复卸载，确认幂等且不删除 DSH/ngrok 用户级 Authtoken；
7. 最后再次 Setup，验证最终可用状态。

由于当前 DSH 正在承担开发任务，“DSH 未运行”失败路径继续由假上游自动化覆盖；真人演练不通过停止 DSH 制造该错误。

## 成功标准

- README/用户指南本身足以让电脑主人完成流程，没有口头补充的隐藏步骤；
- 所有下载和状态变更均经过明确确认，非交互路径没有静默安装；
- DSH 在演练前后均为同一进程、同一回环端口且内容未被读取或修改；
- 网关、分享页、健康端口全部只监听回环，公网仅为 ngrok HTTPS/OAuth；
- 未授权身份不能进入 DSH，二维码中没有任何凭据；
- 停止、重配、卸载和失败恢复行为与文档一致；
- 手机主要操作通过，错误信息足够指向 [`TROUBLESHOOTING.md`](../../TROUBLESHOOTING.md)；
- 验收结果写入 `PROJECT_STATUS.md`、`TESTING.md` 和 `COMPATIBILITY.md`。

## 失败恢复

任何一步失败都先停止新建网关进程和任务，再按清单逆序恢复 ngrok 用户配置、项目工具、`node_modules`/`dist` 和 `.private` 受保护备份。恢复后只启动网关组件并复核 DSH PID；不得用重启电脑、重启 DSH、放宽 ACL、关闭 OAuth 或开放 3080 作为恢复手段。

只有新安装验收通过且电脑主人确认保留新配置后，才可删除受保护备份；删除时再次列出精确路径并单独确认。
