# 测试与验证（V2）

面向开发者：如何在本地运行自动化测试、类型检查与构建，以及当前验证范围。

## 前置

```bash
pnpm install --frozen-lockfile   # 仓库根
cd plugin && pnpm install --frozen-lockfile
```

## 仓库根（核心库）

```powershell
pnpm run typecheck   # tsc -p tsconfig.json --noEmit
pnpm run test        # vitest run
pnpm run build       # tsc -p tsconfig.build.json
```

覆盖范围（全部使用回环假服务、临时密钥和假身份，不读取真实 DSH home、Cookie、API key 或 Tunnel token）：

- 配置：拒绝非回环监听、非 HTTPS public origin、端口冲突、错误下载网络/源模式、带凭据的自定义代理；
- 网关：HTTP 透明代理、Host/Origin/Fetch-Metadata 栅栏、缺失认证、WebSocket 同源认证与跨站拒绝、EventSource/SSE、上传下载、Content-Disposition、no-store 响应头；
- Pairing：一次性票生命周期（active/consumed/expired/none）、QR secret 与 8 位码等价认领、二次认领 403、全局限速 429、隧道停止/URL 变化后票失效；
- Device Session：raw token 只在 cookie、磁盘仅 SHA-256、事务性持久化（失败回滚）、损坏状态 fail-closed、撤销立即生效、默认 30 天 TTL、设备上限；
- Quick Tunnel：两阶段就绪门禁（hostname ≠ ready、`Registered tunnel connection` 信号、Ready 超时 fail-closed、stop-before-ready 无 late-ready）、二进制供应链失败路径（size/SHA/version/Authenticode）、PATH 信任门、下载路由（代理路径 × 下载源）、慢源门与镜像回退；
- 下载源：镜像表只含真实审计通过项；
- 安全头：frame-ancestors/CSP/CORP/no-store。

## 插件（plugin/）

```powershell
cd plugin
pnpm run verify    # tsc host + tsc client（类型）
pnpm run test      # vitest run
pnpm run build     # tsc + tsdown + client types + client boundary 校验
```

覆盖范围：

- Runtime：状态机、开启/停止、初始票只在 Ready 后发放、撤销解耦、下载设置读写校验；
- RPC：`/dsh-remote` 全部端点、错误码映射、bad-request；
- 设置组件：配对卡片状态渲染（QR/码/倒计时/已配对/过期）、停止按钮、重挂载不生成新票；
- Phone 检测：17 例分类矩阵 + UA 变体 + 100% 同步契约（源码扫描锁定无异步探测）；
- Updater / semver：检查、节流、应用、版本复验、Release notes 净化；
- GitHub：Device Flow 并发/限速/过期/错误用户、令牌不落盘断言；
- Wire / 客户端边界：错误码文案表非空、客户端包不引入宿主依赖。

## 验证门禁

- 每次变更后：相关单测 → 全量测试 → typecheck → build（根 + plugin）→ plugin client-boundary。
- 发布前额外：`npm pack` 审计（LICENSE/NOTICE/lib/client/vendor/无 maps/无敏感信息）。

## 说明

- 历史 V1（ngrok 路径）的测试记录属于 Legacy 内容，见被标记的 V1 文档；V2 不再默认使用 ngrok。
- 自动化全绿 ≠ 真人验收通过。真实设备/真机验收结果记录在 `docs/COMPATIBILITY.md`，不得用自动化代替。
