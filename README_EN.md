[简体中文](README.md) | English

# DSH Remote Web Gateway

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%5E22.19%20%7C%7C%20%3E%3D24-339933)](https://nodejs.org/)
[![Host](https://img.shields.io/badge/Host-Windows%20x64-0078D4)](docs/COMPATIBILITY.md)
[![Version](https://img.shields.io/badge/version-v0.1.0--rc-informational)](#)

![Hero](docs/assets/首页Hero图英语.png)

> 📱 Continue DeepSeek Harness securely from your phone

No extra app, no public IP, no router port forwarding. Keep your Windows PC running, scan a QR code from your phone or tablet browser, complete GitHub OAuth authentication, and reach the DeepSeek Harness Web UI already running on that PC.

DSH Remote Web Gateway **does not fork DeepSeek Harness and does not re-implement its UI**. After authentication it transparently proxies the original Web UI, HTTP API, and realtime channels (WebSocket / SSE), including uploads and downloads. The remote end always uses the native DSH that is already running on the host.

> ⭐ If this project helps you, a **Star** in the top-right corner helps others find it too.

## ✨ Highlights

- **📱 Zero install on mobile** — phones and tablets use a modern browser; no app, VPN, or certificate needed.
- **🔐 GitHub OAuth authentication** — a public URL is not a permission. Only the single GitHub (or Microsoft) identity you explicitly configure on the host can enter; everyone else is denied.
- **🌐 No public IP / no port forwarding** — the PC opens an outbound tunnel to ngrok; no inbound port is ever exposed.
- **🖥️ Native DSH Web UI** — no copied UI, no second mobile client, no trimmed features; the Workspace / Session experience stays as close to desktop as possible.
- **🔒 Loopback security boundary** — both the gateway and DSH listen only on `127.0.0.1`; local DSH never binds `0.0.0.0`.
- **⚙️ Background running & self-recovery** — runs as a Windows logon scheduled task and recovers the gateway/ngrok automatically; it manages only the gateway and tunnel, never starting, stopping, or restarting DSH.

## 📱 Mobile & tablet experience

![Mobile and tablet experience](docs/assets/手机平板效果图.png)

Use the original DSH Web UI directly in a phone or tablet browser — Workspace, Sessions, models, tool authorization, plugins, and settings are the same as on desktop, with no extra app.

> Some narrow-screen typography and control density are still being refined; see the [compatibility matrix](docs/COMPATIBILITY.md).

## 🚀 Quick start

### 1. Requirements

- Windows x64 PC (host)
- DeepSeek Harness installed and reachable at `http://127.0.0.1:3080/`
- Node.js `^22.19` or `>=24`
- pnpm `11.19.0`
- an ngrok account (host owner only)
- a GitHub account for sign-in (Microsoft is also supported)

### 2. Get the code

```powershell
git clone https://github.com/summer1238/dsh-remote-web-gateway.git
cd dsh-remote-web-gateway
```

### 3. Start DeepSeek Harness

In a **separate terminal inside the DSH project directory**, and keep it running:

```powershell
pnpm dsh web
```

### 4. First-time setup

In this project directory, run the unified wizard:

```powershell
.\scripts\Setup-NgrokGateway.ps1
```

Follow the wizard to configure ngrok and the single allowed identity. It installs a signature-verified ngrok, installs lockfile-pinned dependencies, and builds.

### 5. Scan the QR code

Once setup completes, the local share page shows a QR code. Scan it from your phone or tablet over cellular data.

### 6. Sign in

Complete the GitHub OAuth sign-in and you are in the full DSH Web UI.

> See the [user guide](docs/USER_GUIDE.md) for full step-by-step instructions, daily usage, and boundaries.

## 🔐 Phone access flow

![Phone access flow](docs/assets/手机访问流程图.png)

The happy path:

```text
Host shows the QR code
  ↓
Phone scans it
  ↓
ngrok free-plan notice page (may appear) → tap Visit Site
  ↓
GitHub OAuth sign-in
  ↓
GitHub Device Verification (may appear)
  ↓
Authenticated
  ↓
DSH's own first-run notice (may appear)
  ↓
Full DSH Web UI
```

**About the ngrok notice page**: on a free endpoint, the browser may first show ngrok's own security/anti-abuse notice. Tap `Visit Site` to continue — that page is served by ngrok, not an error page from this project.

**About GitHub Device Verification**: in a new browser, or when GitHub considers the device unrecognized, GitHub **may** ask for device verification. That is GitHub's own account-security mechanism. This project does not read your email or verification code, and never stores your GitHub password.

## 🧭 How it works

![Architecture](docs/assets/架构与安全边界图.png)

```text
Phone / Tablet Browser
  ↓ HTTPS
ngrok HTTPS edge + GitHub / Microsoft OAuth
  ↓ encrypted outbound tunnel
DSH Remote Web Gateway  127.0.0.1:8787
  ↓
DeepSeek Harness Web    127.0.0.1:3080
```

The gateway and DSH both listen only on loopback, and the host exposes no public inbound port. After authentication, the gateway transparently forwards verified requests to the local DSH.

## 🔐 Security design

- **GitHub / Microsoft OAuth authentication** — ngrok-hosted OAuth, with a second machine-credential check at the gateway.
- **A single explicitly configured identity** — exact email or an immutable GitHub numeric ID, never "anyone can log in".
- **HTTPS encrypted access** — the public path is HTTPS (TLS). Note: this is transport encryption; TLS terminates at the ngrok edge, so this project does not claim application-layer end-to-end encryption.
- **No public port forwarding** — the PC connects outbound only.
- **DSH stays loopback** — local DSH listens only on `127.0.0.1`, never `0.0.0.0`.
- **Gateway same-origin protection** — Host / Origin / Fetch Metadata checks, identity-header stripping, hardened response headers.
- **QR code carries no secrets** — it encodes only the public access URL, never a GitHub password, OAuth credential, cookie, ngrok token, or any other secret.

See the [threat model](docs/THREAT_MODEL.md) for the full security model.

## 🐢 Performance note

The full remote path is "phone browser → mobile network → ngrok edge → tunnel → host network → gateway → DeepSeek Harness". First entry into DSH can be slow, switching large sessions can wait, and remote access is more latency-sensitive than localhost; the experience depends on the mobile network, host network, tunnel latency, DSH's own loading behavior, and session size. The gateway itself is a transparent proxy and does not attribute slowness to any single party.

## 🖥️ Supported platforms

| Role | Platform | Status |
|---|---|---|
| Host | Windows x64 | ✅ Tested |
| Remote client | Modern Chromium / Safari-based browsers (desktop / mobile / tablet) | ✅ Browser access |

> Mobile acceptance is still being recorded: Android has completed real-device sign-in and the root page; iPhone / iPad have not yet been verified item by item. See the [compatibility matrix](docs/COMPATIBILITY.md).

## ⚠️ Current limitations

- DeepSeek Harness itself iterates quickly (current pinned baseline `0.1.0-rc.5`); UI compatibility depends on DSH Web.
- The host currently supports Windows x64 only.
- Public access depends on ngrok; free endpoints can be unstable for some mainland-China mobile networks.
- Some narrow-screen layouts are still being refined.
- Native image picking (gallery/camera) on phones and tablets is a known gap pending a patch.

## 🔧 Troubleshooting

- **`ERR_NGROK_5504`** — the OAuth flow did not finish in time; restart the sign-in from the current share-page URL.
- **QR code won't open** — confirm `http://127.0.0.1:3080/` is reachable locally and the share page is fully ready.
- **Rejected after GitHub sign-in** — the signed-in account does not match the single allowed identity; change it with `-ForceReconfigure`.
- **DSH not running locally** — the terminal running `pnpm dsh web` was closed; start it again and keep it running.
- **Gateway / tunnel not ready** — run `.\scripts\Get-NgrokGatewayStatus.ps1` for a sanitized status.

See [Troubleshooting](docs/TROUBLESHOOTING.md) for the full guide.

## 📚 Documentation

- [User Guide](docs/USER_GUIDE.md) — first-time setup, scanning, daily usage
- [Architecture](docs/ARCHITECTURE.md) — data path, transparent proxy, same-origin boundary
- [Threat Model](docs/THREAT_MODEL.md) — security model and residual risks
- [Troubleshooting](docs/TROUBLESHOOTING.md) — symptom-based recovery
- [Compatibility](docs/COMPATIBILITY.md) — browser and real-device matrix
- [Operations](docs/OPERATIONS.md) — boot recovery, logs, stop and uninstall
- [Testing](docs/TESTING.md) — automation coverage and results
- [Project Status](docs/PROJECT_STATUS.md) — current baseline
- [V1 Plan & Roadmap](docs/RELEASE_V1_PLAN.md) — scope and future path

## 🗺️ Roadmap

- Complete item-by-item acceptance on iPhone / iPad Safari.
- Apply and verify the mobile image-picker patch.
- Refine mobile narrow-screen UX (non-blocking items).
- Evaluate the Cloudflare Named Tunnel + Access path after V1 stabilizes.

See the [V1 plan](docs/RELEASE_V1_PLAN.md) for details.

## 🤝 Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first; report security issues via [SECURITY.md](SECURITY.md), not publicly.

## 👥 Community

Questions or want to share tips? Join the WeChat group:

<img src="docs/assets/2facc7f9661f2da97dcff7d8e5270d26.png" alt="Join WeChat group" width="200">

## 🙏 Acknowledgements

- DeepSeek Harness — the original Web UI being proxied
- [ngrok](https://ngrok.com/) — public HTTPS / OAuth / tunnel
- [GitHub](https://github.com/) — OAuth identity provider and code hosting

## 📄 License

[MIT License](LICENSE) © 2026 summer1238

## ⚠️ Disclaimer

This is a community open-source project with no affiliation with or endorsement by DeepSeek. "DeepSeek Harness" and related names belong to their respective owners.
