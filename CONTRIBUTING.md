# Contributing

Thanks for considering contributing to DSH Remote Web Gateway. This is a small personal open-source project, so the process is intentionally light.

## Before you start

- Read the [README](README.md) and [architecture](docs/ARCHITECTURE.md) to understand what the project does.
- Check the [project status](docs/PROJECT_STATUS.md) and open issues to avoid duplicating work.
- Prefer small, focused changes over large rewrites.

## Workflow

1. Fork the repository.
2. Create a branch with a short, descriptive name (e.g. `fix-cloudflared-docs`).
3. Make your change in small, reviewable commits.
4. Run the checks locally (see below).
5. Open a pull request explaining **what** changed and **why**.
6. Respond to review feedback.

## Running the checks

```powershell
pnpm install --frozen-lockfile
pnpm run check
```

`pnpm run check` runs type checking, the test suite, and the production build. The tests use fake upstreams, temporary keys, and loopback ports only — they never touch a real DSH home, account, or tunnel.

## Pull request checklist

- [ ] The change is described clearly in the PR.
- [ ] Tests pass locally (`pnpm run check`).
- [ ] New behavior is covered by tests where practical.
- [ ] Documentation is updated if behavior or setup changed.
- [ ] No real tokens, OAuth credentials, tunnel secrets, emails, or private URLs are committed.

## What not to commit

Never commit real credentials or private data, including but not limited to:

- `.env` files
- tunnel tokens or credentials (cloudflared authtokens, relay tokens)
- OAuth client secrets or relay tokens
- private keys or certificates
- real email addresses, GitHub user IDs, or public endpoint URLs
- user session data or DSH conversation content

Use the provided `.env.example` as a template instead.

## Security issues

Do **not** report security vulnerabilities in a public issue. Follow [SECURITY.md](SECURITY.md) instead.
