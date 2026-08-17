# Security Policy

## Scope

DSH Remote Web Gateway is a remote-access gateway that combines:

- GitHub / Microsoft OAuth authentication
- an encrypted HTTPS tunnel (ngrok)
- a transparent proxy to a locally running DeepSeek Harness
- access to local files, shells, and tool execution via the proxied DSH UI

Because an authenticated user gains the same high-privilege capabilities as the person sitting at the host computer, we treat security as a first-class concern. This policy explains how to report a vulnerability and which versions are supported.

## Supported versions

The project is under active development and has not yet published a stable release. We currently support only:

- the latest commit on the `main` branch

Releases (once published) will be listed on the [Releases](https://github.com/summer1238/dsh-remote-web-gateway/releases) page, and this section will be updated with the supported release line.

## Reporting a vulnerability

Please **do not** open a public issue for a security vulnerability.

Instead, use GitHub's private reporting flow:

1. Go to the repository's **Security** tab.
2. Click **Report a vulnerability**.
3. Describe the issue, including reproduction steps, affected version/commit, and impact.

If private vulnerability reporting is not yet enabled on this repository, please reach out to the maintainer directly through a private channel.

What to include:

- A clear description of the vulnerability
- The affected version or commit
- Steps to reproduce
- The impact (what an attacker could do)
- Any suggested mitigation (optional)

Please redact any real tokens, cookies, OAuth credentials, personal emails, public URLs, or DSH conversation content from your report.

## Expectations

- We aim to acknowledge a report promptly and to keep you informed of progress.
- We will credit reporters who follow responsible disclosure (unless you prefer to remain anonymous).
- Please allow a reasonable window for a fix before disclosing publicly.

## Security model

For the security boundaries, threats, and residual risks, see [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md).
