# 第一版完成性审计

审计日期：2026-08-17。本文把第一版目标逐条映射到当前权威证据，防止把“代码存在”或“测试全绿”误当成真实移动端和首次安装已经验收。

状态定义：

- **已证明**：当前源码、自动化以及该要求所需的真实运行/实机证据均存在；
- **部分证明**：实现存在，但真实环境证据不完整或用户反馈无法映射到具体步骤；
- **未完成**：目标明确要求且当前证据缺失，不能据此宣称第一版完成。

## 1. 产品与透明代理范围

| 要求 | 当前证据 | 结论 |
|---|---|---|
| 不重做或裁剪 DSH UI | [`gateway.ts`](../src/gateway.ts) 对所有通过策略的路径使用通用代理，没有业务路径白名单；仓库没有独立聊天界面 | 已证明 |
| 静态页面与 HTTP API | [`gateway-http.test.ts`](../test/gateway-http.test.ts) 覆盖路径、查询、Host/Origin 规范化、大请求流、502 和响应头；真实根页面经 relay 后哈希与 3080 一致 | 已证明 |
| WebSocket | [`gateway-websocket.test.ts`](../test/gateway-websocket.test.ts) 覆盖认证 upgrade、跨站拒绝和双向帧；Direct Edge 也有全链路测试 | 已证明 |
| EventSource/SSE | HTTP 测试覆盖 `/plugins/events` 首帧、后续帧、`Last-Event-ID`、查询和不缓冲；真实 3080 经回环核心收到 `text/event-stream` 首帧 | 已证明 |
| 上传与下载传输 | 自动化覆盖 2 MiB 上传、流式下载和 `Content-Disposition`；固定 DSH 源码确认 Session 导出协议 | 网关已证明；真实手机下载/上传未逐项记录，整体目标部分证明 |
| 当前版本其他通信通道 | 固定 DSH commit 扫描只发现 Fetch/HTTP、两条 WebSocket 和开发态 SSE，未发现 WebTransport、WebRTC、XHR、sendBeacon 或 Service Worker | 对固定版本已证明；升级 DSH 必须重扫 |
| Workspace/Session、模型、effort、消息、工具、设置、插件不删减 | 代理没有功能过滤；用户最终反馈手机和平板操作功能正常 | 透明性已证明；实机逐项证据仍不完整 |

## 2. 网络与身份安全

| 要求 | 当前证据 | 结论 |
|---|---|---|
| DSH 只监听回环 | DSH 固定源码默认 `127.0.0.1:3080`；多轮真实检查及受控网关重载未改变 DSH PID/监听；当前 HTTP 200 | 已证明 |
| 核心网关、健康页、分享页只监听回环 | [`config.ts`](../src/config.ts) 和 [`share-server.ts`](../src/share-server.ts) 固定 `127.0.0.1`；端口冲突、安全根和独立健康端口有测试；真实受管非回环监听为 0 | 已证明 |
| 公网仅暴露 HTTPS/OAuth ngrok 入口 | 真实未登录请求由 ngrok 身份入口处理而非返回 DSH；运行 policy 含 OAuth、精确身份 deny、外来 relay 头删除和随机 relay 注入 | 已证明当前单用户入口 |
| 所有 HTTP 与 WebSocket 都认证 | 普通请求和 upgrade 在代理前分别执行身份及同源策略；缺认证、跨站 HTTP/WS 都有自动化拒绝证据 | 已证明 |
| 精确单账号授权 | 交互 Setup 将 GitHub username 解析为不可变数字 ID并要求电脑主人确认；真实 policy 使用精确 ID deny 规则 | 已证明配置行为；非授权真实账号 403 尚未实机记录 |
| QR 不含凭据 | [`share-server.test.ts`](../test/share-server.test.ts) 断言二维码渲染输入严格等于当前 HTTPS origin，未就绪不生成；SVG 安全检查和真实二维码响应通过 | 已证明 |
| 日志和状态不泄露秘密/DSH 内容 | 自动化覆盖 query、请求体、响应体、Cookie/Authorization 和身份脱敏；源码/文档敏感模式扫描通过；运行状态不保存身份值 | 已证明当前检查范围 |
| 会话时长和撤销 | 1–168 小时同源/CSRF 更新、监督器应用和凭据轮换有测试；ngrok 提供 `/ngrok/logout` 和 Dashboard Identities 撤销 | 实现已证明；真实 logout、Dashboard 撤销和 24h 绝对期限未验收 |

## 3. 普通用户安装与生命周期

| 要求 | 当前证据 | 结论 |
|---|---|---|
| 自动环境检查 | Setup 检查 Windows、Node、DSH、ngrok 签名/配置、运行依赖、构建、任务和运行态；缺失依赖默认失败，确认后只执行锁文件安装 | 已证明自动化行为 |
| ngrok 安装与 Authtoken 引导 | Windows x64 官方固定 HTTPS 包、Authenticode `ngrok, Inc.` 和 v3 检查有测试；等价新电脑真人流程完成签名安装和本机 token 配置；分享页含匿名化图示 | 已证明；真人误把 token 放入提示文字后立即重置，脚本与文档已增加 `-AsSecureString` 防错步骤 |
| 身份选择与确认 | GitHub + username 有安全默认值、错误账号/ID/拒绝确认失败关闭；真实单账号规则已运行 | 已证明 |
| 登录自启和故障恢复 | 当前用户 Limited 任务模型有隔离测试；真实两次网关故障分别在 16/22 秒恢复且 DSH PID 不变 | 已证明 |
| 分享/引导同一页面 | 本机页面含状态、URL、复制、二维码、Authtoken 图示、会话策略、管理命令和 DSH 常驻提示；1280px 桌面标题说明保持单行且无横向溢出，既有窄窗口回退仍通过；真实页面就绪 | 已证明 |
| 安全停止与卸载 | 停止、重复卸载和 `WhatIf` 有隔离测试；真实受控停止/恢复未影响 DSH | 停止已证明；真人完整卸载后重装仍未完成 |
| 新电脑/等价全新安装 | 电脑主人只读清单通过后明确批准，将仅网关任务、私有配置、运行态、用户 ngrok 配置、工具、依赖和构建移入可恢复备份；DSH 始终保持原回环进程。随后按用户指南完成签名 ngrok、Authtoken、锁文件依赖、GitHub 固定身份、Limited 登录任务、健康入口、24h/48h 会话设置和手机实际访问 | 主安装路径已证明；完整卸载、重复卸载和备份恢复仍待真人闭环 |

## 4. 移动实机能力

| 要求 | 当前证据 | 结论 |
|---|---|---|
| Android 登录 | 海外移动网络 Android 完成 GitHub OAuth 并进入 DSH；国内移动网络曾出现 ngrok 5504/不可达 | 部分证明，运营商可达性不稳定 |
| Android 核心业务 | 电脑主人最终确认手机操作功能正常 | 广义正面证据；型号、浏览器及 A–E 分项缺失 |
| iPhone | 没有明确为 iPhone/Safari 的设备记录 | **未完成** |
| iPad | 朋友平板加载当前对话并反馈操作正常，但平台/型号/系统/浏览器未知 | 部分证明，不能替代 iPadOS/Safari 记录 |
| Workspace/Session | 当前对话可加载；曾有一次切换 Session 的 history 503，最终反馈未再报告；新版脱敏诊断已部署 | 部分证明，需逐项复测或下次复现定位 |
| 模型、effort、消息流、停止、工具授权、设置、插件 | 最终反馈为“操作功能均正常”，没有对应步骤/结果 | 部分证明，证据粒度不足 |
| 文件下载 | 网关自动化通过，真实移动设备未记录下载文件结果 | **未完成实机证据** |
| 原生图片选择/上传 | 固定 DSH 已确认没有移动端可操作入口；版本固定补丁在隔离副本通过 67 项测试和 apply/rollback | **未完成：真实 DSH 尚未应用和实测** |
| 断线恢复、前后台、横竖屏、软键盘 | 响应式桌面模拟和广义反馈存在，未逐项记录 | **未完成实机证据** |
| 窄屏体验 | 手机/平板均确认没有功能阻断，但存在字体/选项拥挤和堆叠 | 第一版功能门禁无新增阻断；后续体验优化 |

## 5. 工程与文档门禁

| 要求 | 当前证据 | 结论 |
|---|---|---|
| 严格类型、测试和构建 | 12 个测试文件、79 项测试、TypeScript typecheck 和生产 build 通过 | 已证明 |
| PowerShell 兼容性 | 16 个脚本由 Windows PowerShell 5.1 parser 全部通过；关键生命周期在 Windows PowerShell 子进程中测试 | 已证明当前脚本集合 |
| 生产依赖审计 | 2026-08-17 `pnpm audit --prod` 为 0 个已知漏洞，之后未更改依赖 | 已证明该时间点 |
| 敏感信息扫描 | 源码、测试、脚本和文档扫描不含当前真实邮箱、端点、Bearer 或 Authtoken；私有/运行目录不进入扫描输出 | 已证明当前工作区 |
| 用户与运维文档 | README 五分钟开始、用户指南、排障、运维、部署、清洁安装演练、兼容性和状态文档已互链 | 已证明 |
| 固定 DSH 版本 | 当前 `D:\dev\deepseek-harness` 仍为 commit `47f943859bef60e4160492346772ded9b24f765a`；图片补丁 Check 为 `not-applied`、`dshRunning=true`、`safeToApply=false` | 已证明当前基线；补丁门禁未完成 |

## 6. 正式完成前的最小剩余集合

以下任一项未完成时不得把第一版标记为完成：

1. 按 [`CLEAN_INSTALL_REHEARSAL.md`](CLEAN_INSTALL_REHEARSAL.md) 完成剩余的停止、完整卸载、重复卸载和备份恢复；首次安装主路径已经真人通过，恢复前继续保留当前可恢复备份。
2. 在允许暂停 DSH 的维护窗口应用图片选择补丁，完成 DSH InputBar 测试、typecheck、Web build、失败回滚演练，并在恢复 3080 后实测图片选择。
3. 至少一台明确记录的 Android、一台 iPhone Safari 和一台 iPad Safari 分别按 [`MOBILE_ACCEPTANCE.md`](MOBILE_ACCEPTANCE.md) 完成必测项；三种平台不能相互替代，若当前平板实际是 Android，不能把它记为 iPad。
4. 补齐移动下载、断线/前后台、横竖屏、软键盘以及 `/ngrok/logout` 的明确结果；对历史 `session.history` 503 至少完成同 Session 立即复测，若再现则使用已部署的上游状态诊断定位。
5. 最终再运行全量 check、生产依赖审计、Windows PowerShell 解析、敏感信息扫描和真实入口安全检查，并同步所有状态文档。

## 7. 当前结论

第一版的**核心网关、安全边界、引导页面和等价新电脑首次安装主路径已经完成**，真实手机/平板也没有发现新的功能阻断。但完整卸载/恢复、固定平台移动验收和手机图片选择仍缺直接证据，因此项目当前只能称为“第一版发布候选收尾”，不能称为“正式完成”。
