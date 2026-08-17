import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import type { AddressInfo } from 'node:net'
import type { ShareStatusProvider } from './share-status.js'
import type { SessionPolicyInput, SessionPolicyUpdater } from './session-policy.js'
import { MAX_SESSION_HOURS, MIN_SESSION_HOURS } from './session-policy.js'

const require = createRequire(import.meta.url)
const qrCode: typeof import('qrcode') = require('qrcode')
const guideImage = readFile(new URL('../assets/ngrok-authtoken-guide.png', import.meta.url))

const SECURITY_HEADERS = {
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; connect-src 'self'; img-src 'self'; script-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
} as const

const PAGE_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <title>DSH 远程访问设置</title>
  <style>
    :root{color-scheme:dark;font-family:Inter,"Segoe UI","Microsoft YaHei",sans-serif;background:#090c12;color:#edf2ff}*{box-sizing:border-box}
    body{margin:0;min-height:100vh;padding:24px;background:radial-gradient(circle at 18% 0,#182944 0,#090c12 42%)}
    main{width:min(1120px,100%);margin:0 auto}.hero{margin:18px 0 26px}.eyebrow{color:#7ca7ff;font-size:13px;letter-spacing:.12em;text-transform:uppercase;margin:0 0 9px}
    h1{margin:0;font-size:clamp(30px,5vw,48px);line-height:1.08}.lead{color:#aebbd0;line-height:1.7;max-width:none;margin:14px 0 0;white-space:nowrap}
    .grid{display:grid;grid-template-columns:minmax(310px,1fr) minmax(320px,440px);gap:24px;align-items:start}.grid>*{min-width:0}.card{min-width:0;border:1px solid #26344c;border-radius:22px;background:rgba(14,20,31,.95);box-shadow:0 24px 80px rgba(0,0,0,.3);padding:26px}
    h2{margin:0 0 16px;font-size:21px}.status{display:flex;gap:10px;align-items:flex-start;padding:14px 16px;border-radius:14px;background:#111a28;border:1px solid #2a3953}.dot{width:11px;height:11px;flex:0 0 auto;border-radius:50%;margin-top:5px;background:#8290a7;box-shadow:0 0 0 5px rgba(130,144,167,.12)}
    .status.ready .dot{background:#45d483;box-shadow:0 0 0 5px rgba(69,212,131,.12)}.status.degraded .dot,.status.waiting-dsh .dot{background:#ffbe55;box-shadow:0 0 0 5px rgba(255,190,85,.12)}#status-message{margin:0;line-height:1.5}
    .checks{display:grid;gap:9px;margin:18px 0 24px}.check{display:flex;justify-content:space-between;gap:16px;color:#aebbd0;font-size:14px}.check strong{color:#edf2ff;font-weight:600}
    .steps{display:grid;gap:12px}.step{display:grid;grid-template-columns:32px 1fr;gap:12px;padding:13px;border-radius:14px;background:#0b111b;border:1px solid #202e45}.number{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#1c3154;color:#9fbeff;font-weight:800}.step p{margin:2px 0 0;color:#aebbd0;line-height:1.55;font-size:14px}.step strong{color:#edf2ff}
    a{color:#91b3ff}.qr-panel{min-width:0;display:grid;place-items:center;min-height:300px;border-radius:18px;background:#fff;padding:20px;margin-bottom:18px}#qr{width:100%;max-width:320px;height:auto;display:none}#qr-placeholder{color:#4e5a6e;text-align:center;line-height:1.6;max-width:260px}
    .url-row{min-width:0;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px}#public-url{min-width:0;border:1px solid #31415e;border-radius:12px;padding:12px 14px;background:#0a0f18;color:#dfe8f8;font:14px ui-monospace,SFMono-Regular,Consolas,monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}button{border:0;border-radius:12px;padding:0 18px;min-height:44px;background:#4c83f5;color:#fff;font-weight:700;cursor:pointer}button:disabled{cursor:not-allowed;background:#39445a;color:#8f9bb0}
    ol{margin:22px 0 0;padding-left:22px;color:#aebbd0;line-height:1.75}.fine{margin:17px 0 0;color:#72819b;font-size:12px;line-height:1.6}.policy-card,.guide-card,.ops-card{margin-top:24px}.policy-lead,.guide-note,.ops-note{color:#aebbd0;line-height:1.65}.policy-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin:18px 0}.field{display:grid;gap:8px;color:#aebbd0;font-size:14px}.field strong{color:#edf2ff}.field input{width:100%;min-height:46px;border:1px solid #31415e;border-radius:12px;padding:10px 12px;background:#0a0f18;color:#edf2ff;font:16px inherit}.policy-actions{display:flex;align-items:center;gap:14px;flex-wrap:wrap}.policy-result{margin:0;color:#9fb0c9;font-size:13px}.policy-result.error{color:#ff9b9b}.guide-card summary{cursor:pointer;font-size:20px;font-weight:750;list-style-position:inside}.guide-image{display:block;width:100%;height:auto;margin-top:16px;border:1px solid #31415e;border-radius:14px;background:#0a0f18}.command-list{display:grid;gap:12px;margin-top:18px}.command{padding:14px 16px;border:1px solid #26344c;border-radius:14px;background:#0a0f18}.command strong{display:block;margin-bottom:8px}.command code{display:block;overflow-wrap:anywhere;color:#b9d0ff;font:14px ui-monospace,SFMono-Regular,Consolas,monospace}@media(max-width:960px){.lead{white-space:normal}}@media(max-width:800px){body{padding:14px}.grid,.policy-grid{grid-template-columns:1fr}.card{padding:21px}.guide-card summary{font-size:18px}}
  </style>
</head>
<body>
  <main>
    <header class="hero"><p class="eyebrow">DeepSeek Harness Remote Gateway</p><h1>设置、状态与手机分享</h1><p class="lead">首次配置、自检、二维码和日常状态集中在这一个本机页面。页面只监听电脑回环地址，不会通过 ngrok 暴露。</p></header>
    <div class="grid">
      <section class="card">
        <h2>本机自检与首次设置</h2>
        <div id="status" class="status stopped" role="status" aria-live="polite"><span class="dot"></span><p id="status-message">正在读取运行状态…</p></div>
        <div class="checks">
          <div class="check"><span>电脑端 DSH</span><strong id="dsh-check">检查中</strong></div>
          <div class="check"><span>安全网关</span><strong id="gateway-check">检查中</strong></div>
          <div class="check"><span>ngrok HTTPS</span><strong id="tunnel-check">检查中</strong></div>
          <div class="check"><span>登录方式</span><strong id="provider">—</strong></div>
        </div>
        <div class="steps">
          <div class="step"><span class="number">1</span><p><strong>启动并保持 DSH 运行</strong><br>在独立 PowerShell 或 Windows Terminal 中运行 <code>pnpm dsh web</code>，终端可以最小化，但不要关闭或按 <code>Ctrl+C</code>。如果使用 IDE 内置终端，关闭 IDE 也可能结束 DSH。官方 Web UI 应持续运行在 <code>127.0.0.1:3080</code>；本项目不会自动启动、停止或重启它。</p></div>
          <div class="step"><span class="number">2</span><p><strong>配置电脑主人的 ngrok</strong><br><a href="https://dashboard.ngrok.com/signup" target="_blank" rel="noopener noreferrer">注册 ngrok</a>，然后按<a href="#authtoken-guide">下方图示</a>找到 Authtoken 并在本机配置；手机用户不注册 ngrok。</p></div>
          <div class="step"><span class="number">3</span><p><strong>设置允许登录的身份</strong><br>使用统一首次运行脚本选择 GitHub/Microsoft 和唯一允许账号，脚本会安装登录自启。</p></div>
        </div>
        <p class="fine">若首选本机端口已被占用，分享服务会自动尝试后续回环端口，并记录实际页面地址。</p>
      </section>
      <section class="card">
        <h2>手机扫码访问</h2>
        <div class="qr-panel"><img id="qr" alt="手机访问二维码"><div id="qr-placeholder">入口完全健康后，这里才会显示二维码。</div></div>
        <div class="url-row"><div id="public-url" title="当前 HTTPS 地址">尚无可用地址</div><button id="copy" type="button" disabled>复制</button></div>
        <ol><li>手机使用浏览器扫描二维码。</li><li>完成已授权的 GitHub 或 Microsoft 登录。</li><li>认证通过后直接进入完整 DSH Web UI。</li></ol>
        <p class="fine">二维码只包含当前 HTTPS 地址，不包含 Authtoken、Cookie、机器凭据、OAuth 参数或共享密码。</p>
      </section>
    </div>
    <section class="card policy-card">
      <h2>会话安全</h2>
      <p class="policy-lead">这里控制的是 ngrok 登录会话：无操作超时会在持续无请求后要求重新登录；最长登录保持即使一直使用也会到期。第一版允许 1–168 小时（最长 7 天），这是本项目的保守安全上限，不代表 ngrok 官方硬上限。</p>
      <div class="policy-grid">
        <label class="field"><strong>无操作自动退出（小时）</strong><input id="idle-hours" type="number" inputmode="numeric" min="1" max="168" step="1" value="8"></label>
        <label class="field"><strong>最长登录保持（小时）</strong><input id="max-hours" type="number" inputmode="numeric" min="1" max="168" step="1" value="24"></label>
      </div>
      <div class="policy-actions"><button id="save-policy" type="button" disabled>保存并应用</button><p id="policy-result" class="policy-result" role="status" aria-live="polite">读取当前设置中…</p></div>
      <p class="fine">保存会安全轮换 ngrok、核心网关和本轮 relay 凭据，当前连接会短暂断开并自动重连；DSH 不会被启动、停止或重启。手机休眠、网络切换和运营商链路仍可能让浏览器提前重连，因此该时长不是“不掉线保证”。</p>
    </section>
    <details id="authtoken-guide" class="card guide-card" open>
      <summary>图示：在哪里找到 ngrok Authtoken</summary>
      <p class="guide-note">登录 ngrok 后，在左侧选择 <strong>Your Authtoken</strong>，点击页面中的 <strong>Copy</strong>。Authtoken 等同密码，只能在电脑主人本机配置，不要发给手机用户、他人或粘贴到本页面。</p>
      <img class="guide-image" src="/assets/ngrok-authtoken-guide.png" alt="ngrok 控制台 Your Authtoken 菜单和 Copy 按钮位置示意图" loading="lazy">
    </details>
    <section class="card ops-card">
      <h2>日常管理与安全退出</h2>
      <p class="ops-note">首次安装完成后，Setup PowerShell 和本引导页都可以关闭；网关由 Windows 登录计划任务在后台运行。日常只运行“打开分享页”，不要重复运行 Setup。只有承载 <code>pnpm dsh web</code> 的 DSH 终端必须保持运行。以下命令只管理网关和 ngrok，不会停止、重启或修改 DSH。</p>
      <div class="command-list">
        <div class="command"><strong>打开分享页；入口已停止时也会重新启动</strong><code>.\\scripts\\Open-NgrokGatewayPage.ps1</code></div>
        <div class="command"><strong>查看脱敏状态</strong><code>.\\scripts\\Get-NgrokGatewayStatus.ps1</code></div>
        <div class="command"><strong>更换唯一允许登录的 GitHub/Microsoft 账号</strong><code>.\\scripts\\Setup-NgrokGateway.ps1 -ForceReconfigure</code></div>
        <div class="command"><strong>停止当前远程入口，保留登录自启</strong><code>.\\scripts\\Stop-NgrokGateway.ps1</code></div>
        <div class="command"><strong>完全卸载自启并停止远程入口</strong><code>.\\scripts\\Uninstall-NgrokGatewayAutostart.ps1 -StopRuntime</code></div>
      </div>
      <p class="fine">更换账号会重新运行身份核对，确认后短暂重建网关/ngrok 并使旧账号无法继续进入；分享页恢复后新策略即已生效。停止后当前手机连接会断开；保留自启时，可用“打开分享页”命令立即恢复，也会在下次 Windows 登录时恢复。完全卸载会删除本机私有身份配置和待处理会话设置，但不会删除 DSH 数据。</p>
    </section>
  </main>
  <script src="/app.js" defer></script>
</body>
</html>`

const APP_JS = `(() => {
  const byId = (id) => document.getElementById(id)
  const status = byId('status'), message = byId('status-message'), qr = byId('qr')
  const placeholder = byId('qr-placeholder'), url = byId('public-url'), copy = byId('copy')
  const idleHours = byId('idle-hours'), maxHours = byId('max-hours')
  const savePolicy = byId('save-policy'), policyResult = byId('policy-result')
  let currentUrl = ''
  let policyToken = '', policyDirty = false
  const label = (value) => value ? '正常' : '未就绪'
  const providerLabel = (value) => value === 'github' ? 'GitHub OAuth' : value === 'microsoft' ? 'Microsoft OAuth' : '—'
  async function refresh() {
    try {
      const response = await fetch('/api/status', { cache: 'no-store' })
      if (!response.ok) throw new Error('status unavailable')
      const data = await response.json()
      status.className = 'status ' + data.state
      message.textContent = data.message
      byId('dsh-check').textContent = label(data.dshReady)
      byId('gateway-check').textContent = label(data.gatewayReady)
      byId('tunnel-check').textContent = label(data.tunnelPublished)
      byId('provider').textContent = providerLabel(data.provider)
      if (!policyDirty) {
        const idle = typeof data.idleSessionTimeout === 'string' ? /^([1-9][0-9]*)h$/.exec(data.idleSessionTimeout) : null
        const maximum = typeof data.maxSessionDuration === 'string' ? /^([1-9][0-9]*)h$/.exec(data.maxSessionDuration) : null
        if (idle) idleHours.value = idle[1]
        if (maximum) maxHours.value = maximum[1]
        policyResult.textContent = idle && maximum ? '当前：无操作 ' + idle[1] + ' 小时，最长 ' + maximum[1] + ' 小时' : '当前设置尚未由运行状态确认'
      }
      currentUrl = data.ready && typeof data.publicOrigin === 'string' ? data.publicOrigin : ''
      url.textContent = currentUrl || '尚无可用地址'
      url.title = currentUrl || '当前没有已验证的 HTTPS 地址'
      copy.disabled = currentUrl === ''
      qr.style.display = currentUrl === '' ? 'none' : 'block'
      placeholder.style.display = currentUrl === '' ? 'block' : 'none'
      if (currentUrl !== '') qr.src = '/qr.svg?t=' + encodeURIComponent(data.updatedAt)
      else qr.removeAttribute('src')
    } catch {
      status.className = 'status degraded'
      message.textContent = '无法读取本机页面状态，请检查分享服务是否仍在运行。'
      currentUrl = ''
      copy.disabled = true
      qr.style.display = 'none'
      placeholder.style.display = 'block'
    }
  }
  copy.addEventListener('click', async () => {
    if (currentUrl === '') return
    try { await navigator.clipboard.writeText(currentUrl); copy.textContent = '已复制' }
    catch {
      const selection = window.getSelection(), range = document.createRange()
      range.selectNodeContents(url); selection.removeAllRanges(); selection.addRange(range)
      copy.textContent = '请手动复制'
    }
    setTimeout(() => { copy.textContent = '复制' }, 1800)
  })
  for (const input of [idleHours, maxHours]) input.addEventListener('input', () => { policyDirty = true })
  savePolicy.addEventListener('click', async () => {
    const idle = Number(idleHours.value), maximum = Number(maxHours.value)
    if (!Number.isInteger(idle) || !Number.isInteger(maximum) || idle < 1 || maximum > 168 || maximum < idle) {
      policyResult.className = 'policy-result error'; policyResult.textContent = '请输入 1–168 的整数，且最长时长不能小于无操作时长。'; return
    }
    if (!window.confirm('保存后会短暂重启远程入口并轮换凭据，DSH 不受影响。继续吗？')) return
    savePolicy.disabled = true; policyResult.className = 'policy-result'; policyResult.textContent = '正在提交安全重启请求…'
    try {
      const response = await fetch('/api/session-policy', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-dsh-csrf-token': policyToken },
        body: JSON.stringify({ idleHours: idle, maxHours: maximum }),
      })
      if (!response.ok) throw new Error('update rejected')
      policyDirty = false; policyResult.textContent = '已提交；入口恢复后页面会显示新的生效值。'
    } catch {
      policyResult.className = 'policy-result error'; policyResult.textContent = '保存失败或已有更新处理中，请稍后重试。'
    } finally { savePolicy.disabled = policyToken === '' }
  })
  async function loadPolicyToken() {
    try {
      const response = await fetch('/api/session-policy-token', { cache: 'no-store' })
      if (!response.ok) return
      const data = await response.json()
      if (typeof data.token === 'string') { policyToken = data.token; savePolicy.disabled = false }
    } catch { policyResult.className = 'policy-result error'; policyResult.textContent = '当前页面不能修改会话设置。' }
  }
  void loadPolicyToken(); void refresh(); setInterval(() => { void refresh() }, 5000)
})()`

export interface ShareServerConfig {
  readonly listenHost: '127.0.0.1'
  readonly preferredPort: number
  readonly portAttempts: number
}

export interface ShareServerDependencies {
  readonly statusProvider: ShareStatusProvider
  readonly renderQr?: (value: string) => Promise<string>
  readonly sessionPolicyUpdater?: SessionPolicyUpdater
}

export interface RunningShareServer {
  readonly server: Server
  readonly port: number
  readonly url: URL
  close(): Promise<void>
}

function send(response: ServerResponse, status: number, contentType: string, body: string, headOnly: boolean): void {
  response.writeHead(status, {
    ...SECURITY_HEADERS,
    'content-length': Buffer.byteLength(body),
    'content-type': contentType,
  })
  response.end(headOnly ? undefined : body)
}

function sendEmpty(response: ServerResponse, status: number): void {
  response.writeHead(status, { ...SECURITY_HEADERS, 'content-length': '0' })
  response.end()
}

async function readJsonBody(request: IncomingMessage, limit: number): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)
    size += buffer.byteLength
    if (size > limit) throw new Error('body-too-large')
    chunks.push(buffer)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
}

function tokenMatches(actual: string | undefined, expected: string): boolean {
  if (actual === undefined) return false
  const actualBytes = Buffer.from(actual)
  const expectedBytes = Buffer.from(expected)
  return actualBytes.byteLength === expectedBytes.byteLength && timingSafeEqual(actualBytes, expectedBytes)
}

function sendBuffer(response: ServerResponse, status: number, contentType: string, body: Buffer, headOnly: boolean): void {
  response.writeHead(status, {
    ...SECURITY_HEADERS,
    'content-length': body.byteLength,
    'content-type': contentType,
  })
  response.end(headOnly ? undefined : body)
}

async function defaultRenderQr(value: string): Promise<string> {
  return await qrCode.toString(value, {
    type: 'svg', errorCorrectionLevel: 'M', margin: 2, width: 320,
    color: { dark: '#09111fff', light: '#ffffffff' },
  })
}

async function bindWithFallback(server: Server, config: ShareServerConfig): Promise<number> {
  const attempts = config.preferredPort === 0 ? 1 : config.portAttempts
  let lastError: Error | undefined
  for (let offset = 0; offset < attempts; offset += 1) {
    const candidate = config.preferredPort === 0 ? 0 : config.preferredPort + offset
    if (candidate > 65535) break
    try {
      await new Promise<void>((resolve, reject) => {
        const onError = (error: Error): void => { server.off('listening', onListening); reject(error) }
        const onListening = (): void => { server.off('error', onError); resolve() }
        server.once('error', onError)
        server.once('listening', onListening)
        server.listen(candidate, config.listenHost)
      })
      return (server.address() as AddressInfo).port
    } catch (error) {
      lastError = error as Error
      if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error
    }
  }
  throw new Error(`no available loopback share port after ${String(attempts)} attempts`, { cause: lastError })
}

export async function startShareServer(
  config: ShareServerConfig,
  dependencies: ShareServerDependencies,
): Promise<RunningShareServer> {
  if (config.listenHost !== '127.0.0.1') throw new Error('share server must listen on 127.0.0.1')
  if (!Number.isInteger(config.preferredPort) || config.preferredPort < 0 || config.preferredPort > 65535) {
    throw new Error('preferred share port must be an integer between 0 and 65535')
  }
  if (!Number.isInteger(config.portAttempts) || config.portAttempts < 1 || config.portAttempts > 100) {
    throw new Error('share port attempts must be an integer between 1 and 100')
  }
  const renderQr = dependencies.renderQr ?? defaultRenderQr
  const policyToken = randomBytes(32).toString('base64url')
  let boundPort = config.preferredPort
  const server = createServer((request, response) => {
    void (async () => {
      const expectedHost = `127.0.0.1:${String(boundPort)}`
      if (request.headers.host !== expectedHost) { sendEmpty(response, 421); return }
      const method = request.method ?? ''
      let pathname: string
      try { pathname = new URL(request.url ?? '/', `http://${expectedHost}`).pathname }
      catch { sendEmpty(response, 400); return }
      if (method === 'POST' && pathname === '/api/session-policy') {
        if (dependencies.sessionPolicyUpdater === undefined) { send(response, 503, 'application/json; charset=utf-8', '{"error":"unavailable"}', false); return }
        if (request.headers.origin !== `http://${expectedHost}`
          || request.headers['sec-fetch-site'] !== 'same-origin'
          || request.headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json'
          || !tokenMatches(typeof request.headers['x-dsh-csrf-token'] === 'string'
            ? request.headers['x-dsh-csrf-token'] : undefined, policyToken)) {
          send(response, 403, 'application/json; charset=utf-8', '{"error":"forbidden"}', false); return
        }
        let parsed: unknown
        try { parsed = await readJsonBody(request, 1024) }
        catch { send(response, 400, 'application/json; charset=utf-8', '{"error":"invalid-request"}', false); return }
        if (typeof parsed !== 'object' || parsed === null) {
          send(response, 400, 'application/json; charset=utf-8', '{"error":"invalid-request"}', false); return
        }
        const record = parsed as Record<string, unknown>
        const input: SessionPolicyInput = {
          idleHours: typeof record.idleHours === 'number' ? record.idleHours : Number.NaN,
          maxHours: typeof record.maxHours === 'number' ? record.maxHours : Number.NaN,
        }
        if (!Number.isInteger(input.idleHours) || !Number.isInteger(input.maxHours)
          || input.idleHours < MIN_SESSION_HOURS || input.idleHours > MAX_SESSION_HOURS
          || input.maxHours < MIN_SESSION_HOURS || input.maxHours > MAX_SESSION_HOURS
          || input.maxHours < input.idleHours) {
          send(response, 400, 'application/json; charset=utf-8', '{"error":"invalid-duration"}', false); return
        }
        try { await dependencies.sessionPolicyUpdater(input) }
        catch { send(response, 409, 'application/json; charset=utf-8', '{"error":"update-pending"}', false); return }
        send(response, 202, 'application/json; charset=utf-8', '{"accepted":true}', false); return
      }
      if (method !== 'GET' && method !== 'HEAD') {
        response.setHeader('allow', 'GET, HEAD'); sendEmpty(response, 405); return
      }
      const headOnly = method === 'HEAD'
      if (pathname === '/') { send(response, 200, 'text/html; charset=utf-8', PAGE_HTML, headOnly); return }
      if (pathname === '/app.js') { send(response, 200, 'text/javascript; charset=utf-8', APP_JS, headOnly); return }
      if (pathname === '/assets/ngrok-authtoken-guide.png') {
        sendBuffer(response, 200, 'image/png', await guideImage, headOnly); return
      }
      if (pathname === '/healthz') { send(response, 200, 'application/json; charset=utf-8', '{"ok":true}', headOnly); return }
      if (pathname === '/api/status') {
        send(response, 200, 'application/json; charset=utf-8', JSON.stringify(await dependencies.statusProvider()), headOnly); return
      }
      if (pathname === '/api/session-policy-token') {
        if (dependencies.sessionPolicyUpdater === undefined) {
          send(response, 503, 'application/json; charset=utf-8', '{"error":"unavailable"}', headOnly); return
        }
        send(response, 200, 'application/json; charset=utf-8', JSON.stringify({ token: policyToken }), headOnly); return
      }
      if (pathname === '/qr.svg') {
        const status = await dependencies.statusProvider()
        if (!status.ready || status.publicOrigin === undefined) {
          send(response, 503, 'application/json; charset=utf-8', '{"error":"not-ready"}', headOnly); return
        }
        const svg = await renderQr(status.publicOrigin)
        if (!svg.startsWith('<svg') || /<script[\s>]/i.test(svg)) throw new Error('QR renderer returned unsafe SVG')
        send(response, 200, 'image/svg+xml; charset=utf-8', svg, headOnly); return
      }
      sendEmpty(response, 404)
    })().catch(() => {
      if (!response.headersSent) send(response, 500, 'application/json; charset=utf-8', '{"error":"internal"}', false)
      else response.destroy()
    })
  })

  boundPort = await bindWithFallback(server, config)
  return {
    server,
    port: boundPort,
    url: new URL(`http://127.0.0.1:${String(boundPort)}/`),
    async close() {
      if (!server.listening) return
      const closed = new Promise<void>((resolve) => { server.close(() => { resolve() }) })
      server.closeAllConnections()
      await closed
    },
  }
}
