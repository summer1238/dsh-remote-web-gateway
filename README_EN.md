<div align="right">

[简体中文](README.md) · English

</div>

# DSH Remote Web Gateway

## **Keep using DeepSeek Harness from your phone.**

### **Scan a code, and the DSH on your computer goes with you.**

### **A link is not permission · One-time pairing · GitHub identity · Per-device authorization, revocable anytime**

### **No remote desktop · No SSH · No public IP / port forwarding**

![DSH Remote Web Gateway mobile access](docs/assets/hero-zh.png)
---

## **Your DSH is still working on the computer — and you already left?**

You are on your way home, and the Agent is still running tasks.

You just want to pull out your phone and see:

### **What's it doing? Did it finish?**

Then it stops and waits for your confirmation while you're away.

Or you're already in bed and you suddenly think:

> "I still need to add one more thing to that request."

What you actually want is simple:

### **Open your phone and keep using the exact DeepSeek Harness that is running on your computer.**

**That is what DSH Remote Web Gateway does.**

No need to squeeze your whole Windows desktop into a phone, and no need to deploy a second Agent on your phone.

**Projects, sessions, tools, and Agents stay on the computer.**

## **You simply take DSH with you.**

---

## ⭐ [**Does this project solve your problem? Give it a Star →**](https://github.com/summer1238/dsh-remote-web-gateway)

### **A Star is not a requirement to install, and it changes nothing about the features.**

### It only lets me know:

## **This project is worth maintaining, and it helps more people searching for "DSH on your phone" find it.**

---

# 🚀 **One command, and you're ready**

> Once the official npm package is released, install with this single command:

```bash
dsh plugin --profile web add dsh-remote-web-gateway
```

### After installing:

## **Restart DSH → Settings → Remote Control → Enable remote control → Scan with your phone**

**That's it.**

### 📘 [**First time? Open the User Guide →**](docs/USER_GUIDE_EN.md)

Install, pairing, a second device, revoking access, updates, and common issues — all covered step by step.

### 🤖 [**Don't want to install it yourself? Let an AI do it →**](docs/USER_GUIDE_EN.md#ai-assisted-install)

Send the project link and the ready-made prompt from the User Guide to DSH, Codex, Claude Code, or another coding agent.

**An agent that can run your terminal can help install it directly; an agent that cannot touch your computer can still walk you through the official docs step by step.**

---

# **DSH on your phone is not a "miniature Windows"**

![DSH on your phone, not a miniature Windows](docs/assets/mobile-showcase-zh.png)
Remote desktop solves this question:

> How do I fit my whole computer into a phone screen?

We solve this one:

> ## **How do I keep using DSH after I leave the computer?**

The Agent on your computer keeps working.

From your phone you can:

### **Check progress · Continue conversations · See results · Handle the actions that need your confirmation**

What your phone shows is DSH.

## **Not a Windows desktop that needs endless zooming and dragging.**

---

# **You just want DSH on your phone — do you really need all that hassle?**

### **To glance at your Agent, do you really need to remote into all of Windows?**

No.

## **Take only DSH to your phone.**

### **To reach your computer from your phone, do you really need a VPS, SSH, and router port forwarding first?**

Not by default.

## **One click sets up a Cloudflare Quick Tunnel.**

### **To use DSH from your phone, do you really need to redeploy an Agent?**

No.

## **Keep using the DSH, projects, and tools already running on your computer.**

### **For convenience, should a long-lived token really travel around inside every link?**

We chose a different way:

## **One-time pairing + per-device authorization + revoke anytime.**

---

# **Getting connected is only the first step. Security is the default design.**

![Security model: a link is not permission](docs/assets/security-model-zh.png)

Making DSH reachable from a phone is not that hard.

**A reverse proxy plus a tunnel** can get a Web UI onto a phone quickly.

What is actually hard:

## **Who gets in?**

## **What happens when a credential leaks?**

## **Can an authorized device be un-authorized later?**

Because behind DSH is not an ordinary web page.

It can reach:

**Your project source code, development files, local tools, and the model capabilities you have configured.**

If this is a company development machine, an overly simple remote entry risks more than "someone sees a page".

It can expose your development environment.

Someone could even keep calling the model quota you already paid for.

### **Waking up to a drained API quota is only one of the milder outcomes.**

So we never treated:

> "the phone can open it"

as:

> "remote access is done".

The whole access flow looks more like:

```text
Temporary connection
    ↓
One-time pairing / GitHub identity
    ↓
Per-device authorization
    ↓
Continuous authentication
    ↓
Revoke anytime
    ↓
DeepSeek Harness
```

## **A link is not permission.**

Having the address does not mean you have control of DSH.

## **The pairing credential is not a long-lived password.**

First pairing uses a one-time credential instead of a universal long-lived token riding along in every QR code and link.

## **Every device is authorized independently.**

Not every phone shares one long-lived master key.

## **Authorization can be taken back.**

A device no longer trustworthy?

**Revoke it from the computer.**

For the full security boundary — what we protect against and what we don't:

### 🛡️ [**Read the full Threat Model →**](docs/THREAT_MODEL.md)

---

# **A reverse proxy could do it — why did we make it this complex?**

Because a minimal implementation mainly solves:

> ## **How do I open this page from the outside?**

We also wanted to solve:

> ## **How do I make it actually suitable for long-term remote use?**

So beyond the connection, we added:

**One-time pairing · per-device Device Sessions · single / global revocation · HTTP / WebSocket authentication · a loopback-only management plane · optional GitHub identity**

We would rather make this slightly more complex.

## **Than mistake "it opens" for "it is safe to trust".**

---

# **How does it actually connect?**

![Connection flow: phone → HTTPS → Cloudflare Quick Tunnel → gateway → DSH](docs/assets/architecture-zh.png)
```text
Phone browser
     │
     │ HTTPS
     ▼
Cloudflare Quick Tunnel
     │
     ▼
DSH Remote Web Gateway
     │
     │ 127.0.0.1
     ▼
DeepSeek Harness
```

The computer establishes the Tunnel outbound.

## **DeepSeek Harness and the Gateway still listen only on the local machine.**

So by default you need no public IP, and no new inbound port on your router.

### 🏗️ [**Read the Architecture notes →**](docs/ARCHITECTURE.md)

---

# **The capabilities you will actually use**

### 📱 **Phone-tailored UI**
Not a desktop UI squeezed onto a phone.

### ⚡ **One-click Quick Tunnel**
No VPS, SSH, or port forwarding by default.

### 🔐 **One-time QR scan / 8-digit pairing code**
First-time device access, simple and direct.

### 📱 **Per-device authorization**
Multiple devices each get their own access rights.

### 🚫 **Revoke anytime**
Take back access from a single device or from all devices, right from the computer.

### 🐙 **Optional GitHub identity**
Bind your GitHub identity if you want to.

### 🌐 **Automatic network adaptation**
Uses the system / environment proxy, and falls back to verified mirror paths when the official download is failing.

### 🔄 **Update reminders**
You are notified when a new version exists; you confirm the install, and your working DSH is never restarted behind your back.

---

# 📚 **Documentation**

### 📘 [**User Guide**](docs/USER_GUIDE_EN.md)
**Start here if it's your first time.**

It also includes copy-paste prompts for installing / troubleshooting with an AI.

### 🧰 [**Troubleshooting**](docs/TROUBLESHOOTING.md)
Common issues with the tunnel, downloads, pairing, network, and updates.

### 🛡️ [**Threat Model**](docs/THREAT_MODEL.md)
What we protect, what we trust, and where the security boundary is.

### 🏗️ [**Architecture**](docs/ARCHITECTURE.md)
How Quick Tunnel, the Gateway, DSH, and device authorization fit together.

### 💻 [**Compatibility**](docs/COMPATIBILITY.md)
Which platforms are actually verified, and which are not yet.

### 🔐 [**Security Policy**](SECURITY.md)
Found a security issue? Report it here.

### 📋 [**CHANGELOG**](CHANGELOG.md)
Version changes and update contents.

---

# 🤖 **Stuck? Hand the project link to an AI**

```text
https://github.com/summer1238/dsh-remote-web-gateway
```

Send:

### **The project link + your error message / screenshot**

to DSH, Codex, Claude Code, or another AI.

Tell it:

> **First read this project's README, User Guide, and Troubleshooting, then help me debug according to the project's current docs.**

### 🤖 [**Have an AI install / debug for you →**](docs/USER_GUIDE_EN.md#ai-assisted-install)

---

# **Open source**

## ☕ If it actually helped you

This project will always stay **free and open source**.

If it saved you a remote-desktop hassle, a VPS, or just let you keep using DSH comfortably after work —

that is already worth it.

### If you would like to support future maintenance, you can also buy me a Coke. ❤️

**Users in China: WeChat Pay / Alipay**

<p align="center">
  <img src="docs/assets/wechat-pay.png" alt="WeChat Pay donation QR code" width="220" />
  &nbsp;&nbsp;&nbsp;
  <img src="docs/assets/alipay-pay.png" alt="Alipay donation QR code" width="220" />
</p>

### Of course, sponsoring is never a condition for using this project — but a Star ⭐ really matters!

### Leave one ⭐ and I will already be very happy.

### Join the community — it is more than Issues, pull requests, device-compatibility reports, and suggestions: it is a fun, friendly vibe-coding group!

**Great projects are shared there all the time**

![DSH Remote Web Gateway community](docs/assets/communicate.png)

### [**See CONTRIBUTING.md →**](CONTRIBUTING.md)

This project is licensed under the [MIT License](LICENSE).

DSH Remote Web Gateway is a DeepSeek community open-source project — not an official DeepSeek product.

---

# ⭐ **If it actually got you away from your desk, please leave a Star**

![Continue your work from your phone](docs/assets/continue-work.png)

The Agent on your computer keeps running.

You have already left the office.

And you finish the task from your phone.

## **That is what this project is for.**

### ⭐ [**Please remember to Star DSH Remote Web Gateway so more DSH users can find it →**](https://github.com/summer1238/dsh-remote-web-gateway)
