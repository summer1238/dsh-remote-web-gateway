# DSH compatibility patches

These patches are intentionally kept outside the running DeepSeek Harness
worktree. Apply only during a planned DSH maintenance window and only after
checking the pinned upstream commit.

## Mobile image picker

`dsh-0.1.0-rc.5-mobile-image-picker.patch` targets DSH commit
`47f943859bef60e4160492346772ded9b24f765a`. It adds a native multi-image file
picker to the existing composer and reuses the same intake limits, error copy,
draft rail, serialization and host validation as paste and drag/drop.

Validation performed in an isolated clone:

- `git apply --check` against the pinned commit.
- `packages/client/ui-conversation/tests/input-bar.client.spec.tsx`: 67 passed.
- Maintenance script state transition: `not-applied -> applied -> not-applied`.
- Final isolated worktree after rollback: clean.
- Real 3080 worktree: read-only preflight reports the listener and refuses hot apply.
- The running `127.0.0.1:3080` DSH instance was not edited or restarted.

The full DSH project-reference typecheck still belongs to the maintenance
window because it builds dependency outputs. The isolated direct `tsc --noEmit`
command is not a valid substitute for this composite workspace and fails on
missing referenced build outputs before it can be used as evidence.

## Safe maintenance commands

Read-only preflight is safe while DSH is running:

```powershell
.\scripts\Invoke-DshMobileImagePickerPatch.ps1 -Action Check
```

The script discovers Git from the current user's bundled Codex runtime when
present, then falls back to `git.exe` on `PATH`; it does not contain a fixed
Windows username. If DSH is installed elsewhere, pass its absolute repository
path with `-DshRoot`.

Apply and rollback deliberately refuse to run while port 3080 has a listener,
require the exact pinned commit, reject pre-existing changes in the three target
files, and verify the reverse/forward patch after mutation. During a maintenance
window, stop DSH first and then run one of:

```powershell
.\scripts\Invoke-DshMobileImagePickerPatch.ps1 -Action Apply
.\scripts\Invoke-DshMobileImagePickerPatch.ps1 -Action Rollback
```

Both modifying actions use PowerShell confirmation. The script never stops or
starts DSH and never uses `git checkout`, `reset`, or another destructive
worktree command.

After Apply succeeds, keep DSH stopped and validate from the DSH repository
with its declared Node/pnpm versions before restarting it:

```powershell
pnpm exec vitest run packages/client/ui-conversation/tests/input-bar.client.spec.tsx
pnpm run typecheck
pnpm run build:web
```

Only after those commands pass should the computer owner start `pnpm dsh web`
again and perform Android/iPhone/iPad D3/D4 checks from
`docs/MOBILE_ACCEPTANCE.md`. If validation fails, leave DSH stopped, capture
only non-sensitive error text, and run the Rollback action.
