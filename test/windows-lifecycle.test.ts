import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'

const powershell = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
const tempRoots: string[] = []

afterEach(async () => {
  await Promise.all(tempRoots.splice(0).map(async root => { await rm(root, { recursive: true, force: true }) }))
})

interface PowerShellResult {
  readonly code: number | null
  readonly stdout: string
  readonly stderr: string
}

interface RehearsalReadinessResult {
  readonly schemaVersion: number
  readonly readOnly: boolean
  readonly requiresExplicitApproval: boolean
  readonly readyForMaintenanceApproval: boolean
  readonly checks: {
    readonly dshHttpReady: boolean
    readonly dshListenerInventorySucceeded: boolean
    readonly dshLoopbackOnly: boolean
    readonly dshOwningPids: readonly number[]
    readonly scheduledTaskPresent: boolean
    readonly privateConfigPresent: boolean
    readonly privateAclVerified: boolean
    readonly privateAclExact: boolean
    readonly pathInventorySucceeded: boolean
    readonly ngrokUserConfigPresent: boolean
    readonly dependenciesPresent: boolean
    readonly buildPresent: boolean
    readonly fixedScopeVerified: boolean
  }
  readonly warnings: readonly string[]
}

async function runPowerShell(script: string, args: readonly string[] = [], env: NodeJS.ProcessEnv = {}, timeoutMs = 20_000): Promise<PowerShellResult> {
  return await new Promise((resolveRun, rejectRun) => {
    const child = spawn(powershell, [
      '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, ...args,
    ], { windowsHide: true, env: { ...process.env, ...env } })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8'); child.stdout.on('data', chunk => { stdout += String(chunk) })
    child.stderr.setEncoding('utf8'); child.stderr.on('data', chunk => { stderr += String(chunk) })
    const timer = setTimeout(() => { child.kill(); rejectRun(new Error(`PowerShell timed out: ${script}`)) }, timeoutMs)
    child.once('error', error => { clearTimeout(timer); rejectRun(error) })
    child.once('exit', code => { clearTimeout(timer); resolveRun({ code, stdout, stderr }) })
  })
}

async function createProject(prefix: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), prefix))
  tempRoots.push(root)
  await Promise.all([
    mkdir(join(root, 'scripts'), { recursive: true }),
    mkdir(join(root, 'dist'), { recursive: true }),
    mkdir(join(root, '.tools', 'ngrok'), { recursive: true }),
    mkdir(join(root, 'node_modules', 'http-proxy-3'), { recursive: true }),
    mkdir(join(root, 'node_modules', 'jose'), { recursive: true }),
    mkdir(join(root, 'node_modules', 'qrcode'), { recursive: true }),
  ])
  await Promise.all([
    writeFile(join(root, 'node_modules', 'http-proxy-3', 'package.json'), '{}', 'utf8'),
    writeFile(join(root, 'node_modules', 'jose', 'package.json'), '{}', 'utf8'),
    writeFile(join(root, 'node_modules', 'qrcode', 'package.json'), '{}', 'utf8'),
  ])
  return root
}

async function compileFakeNgrok(root: string): Promise<void> {
  const source = String.raw`using System;
public static class Program {
  public static int Main(string[] args) {
    if (args.Length > 0 && args[0] == "version") {
      Console.WriteLine("ngrok version 3.99.0");
      return 0;
    }
    return Environment.GetEnvironmentVariable("FAKE_NGROK_CONFIG_OK") == "1" ? 0 : 1;
  }
}`
  const compiler = join(root, 'compile-fake-ngrok.ps1')
  await writeFile(compiler, String.raw`$ErrorActionPreference = 'Stop'
$source = @'
${source}
'@
Add-Type -TypeDefinition $source -Language CSharp -OutputAssembly '${join(root, '.tools', 'ngrok', 'ngrok.exe').replaceAll("'", "''")}' -OutputType ConsoleApplication
`, 'utf8')
  const result = await runPowerShell(compiler, [], {}, 30_000)
  expect(result.code, result.stderr).toBe(0)
}

const setupStatusStub = String.raw`[CmdletBinding()] param([switch]$PassThru,[switch]$AsJson,[switch]$Quiet)
$root = Split-Path -Parent $PSScriptRoot
$ready = Test-Path -LiteralPath (Join-Path $root '.tmp\installed.count')
$value = [pscustomobject]@{ healthy=$ready; shareReady=$ready; shareAddress=if($ready){'http://127.0.0.1:8790'}else{$null} }
if($PassThru){$value}elseif($AsJson){$value|ConvertTo-Json -Compress}elseif(-not $Quiet){$value}
`

const setupInstallStub = String.raw`[CmdletBinding()] param(
  [string]$Provider,[string]$AllowedEmail,[string]$AllowedProviderUserId,[string]$NodeExecutable,
  [string]$IdleSessionTimeout,[string]$MaxSessionDuration,[switch]$StartNow
)
$root = Split-Path -Parent $PSScriptRoot
$temp = Join-Path $root '.tmp'; New-Item -ItemType Directory -Force -Path $temp | Out-Null
$countFile = Join-Path $temp 'installed.count'
$count = if(Test-Path -LiteralPath $countFile){[int](Get-Content -LiteralPath $countFile -Raw)}else{0}
[IO.File]::WriteAllText($countFile,[string]($count+1))
$safe = [ordered]@{provider=$Provider;hasEmail=-not [string]::IsNullOrWhiteSpace($AllowedEmail);hasUserId=-not [string]::IsNullOrWhiteSpace($AllowedProviderUserId);userId=$AllowedProviderUserId;idle=$IdleSessionTimeout;maximum=$MaxSessionDuration;startNow=[bool]$StartNow}
[IO.File]::WriteAllText((Join-Path $temp 'install.safe.json'),($safe|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false))
`

const setupStopStub = String.raw`[CmdletBinding()] param()
$root=Split-Path -Parent $PSScriptRoot; New-Item -ItemType Directory -Force -Path (Join-Path $root '.tmp')|Out-Null
[IO.File]::WriteAllText((Join-Path $root '.tmp\setup-stop.called'),'1')
`

const setupOpenStub = String.raw`[CmdletBinding()] param([switch]$NoOpenBrowser)
$root=Split-Path -Parent $PSScriptRoot
[IO.File]::WriteAllText((Join-Path $root '.tmp\open.called'),[string][bool]$NoOpenBrowser)
`

const setupNgrokInstallerStub = String.raw`[CmdletBinding()] param([switch]$Force)
$root=Split-Path -Parent $PSScriptRoot; $destination=Join-Path $root '.tools\ngrok\ngrok.exe'
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $destination)|Out-Null
Copy-Item -LiteralPath $env:FAKE_NGROK_SOURCE -Destination $destination
[IO.File]::WriteAllText((Join-Path $root '.tmp\ngrok-installer.called'),'verified-stub')
[IO.File]::WriteAllText((Join-Path $root '.tmp\ngrok-installer.force'),[string][bool]$Force)
`

const setupHarness = String.raw`$ErrorActionPreference='Stop'
function Get-ScheduledTask { param([string]$TaskName,[object]$ErrorAction) if($env:FAKE_TASK_PRESENT -eq '1'){[pscustomobject]@{TaskName=$TaskName}} }
function Get-AuthenticodeSignature { param($LiteralPath)
  $root=Split-Path -Parent (Split-Path -Parent $env:FAKE_SETUP)
  $installed=Test-Path -LiteralPath (Join-Path $root '.tmp\ngrok-installer.called')
  $valid=$env:FAKE_SETUP_SIGNER_VALID -ne '0' -or ($env:FAKE_SETUP_TRUST_AFTER_INSTALL -eq '1' -and $installed)
  $status=if($valid){[System.Management.Automation.SignatureStatus]::Valid}else{[System.Management.Automation.SignatureStatus]::HashMismatch}
  $subject=if($valid){'CN="ngrok, Inc.", O="ngrok, Inc.", C=US'}else{'CN="Unexpected Publisher"'}
  [pscustomobject]@{Status=$status;SignerCertificate=[pscustomobject]@{Subject=$subject}}
}
function Invoke-WebRequest { param([switch]$UseBasicParsing,[string]$Uri,[int]$TimeoutSec)
  if($Uri -ne 'http://127.0.0.1:3080/'){throw 'Unexpected non-fake health URL'}
  $marker=Join-Path (Split-Path -Parent $env:FAKE_SETUP) '..\.tmp\dsh-health.checked'; New-Item -ItemType Directory -Force -Path (Split-Path -Parent $marker)|Out-Null
  [IO.File]::WriteAllText($marker,'loopback-only')
  [pscustomobject]@{StatusCode=200}
}
$parameters=@{Provider='github';AllowedProviderUserId='900000001';NodeExecutable=$env:FAKE_NODE;NonInteractive=$true;NoOpenBrowser=$true}
if($env:FAKE_FORCE -eq '1'){$parameters.ForceReconfigure=$true}
if($env:FAKE_INSTALL_NGROK -eq '1'){$parameters.InstallNgrok=$true}
if($env:FAKE_INSTALL_DEPENDENCIES -eq '1'){$parameters.InstallDependencies=$true}
if($env:FAKE_PNPM){$parameters.PnpmExecutable=$env:FAKE_PNPM}
& $env:FAKE_SETUP @parameters
`

const setupInteractiveIdentityHarness = String.raw`$ErrorActionPreference='Stop'
function Get-ScheduledTask { param([string]$TaskName,[object]$ErrorAction) }
function Get-AuthenticodeSignature { param($LiteralPath)
  [pscustomobject]@{Status=[System.Management.Automation.SignatureStatus]::Valid;SignerCertificate=[pscustomobject]@{Subject='CN="ngrok, Inc.", O="ngrok, Inc.", C=US'}}
}
function Invoke-WebRequest { param([switch]$UseBasicParsing,[string]$Uri,[int]$TimeoutSec)
  if($Uri -ne 'http://127.0.0.1:3080/'){throw 'Unexpected non-fake health URL'}
  [pscustomobject]@{StatusCode=200}
}
function Invoke-RestMethod { param($Uri,$Headers,$TimeoutSec)
  if($Uri -ne 'https://api.github.com/users/owner-test'){throw 'Unexpected GitHub lookup URL'}
  [pscustomobject]@{login='Owner-Test';id='900000001'}
}
function Read-Host { param([string]$Prompt)
  if($Prompt -like 'Sign-in provider:*'){return $env:FAKE_PROVIDER_SELECTION}
  if($Prompt -like 'GitHub identity step 1/2*'){return $env:FAKE_IDENTITY_SELECTION}
  if($Prompt -like 'GitHub identity step 2/2*'){return 'owner-test'}
  if($Prompt -like 'Authorize only this GitHub account?*'){return $env:FAKE_CONFIRM_IDENTITY}
  throw "Unexpected prompt: $Prompt"
}
& $env:FAKE_SETUP -NodeExecutable $env:FAKE_NODE -NoOpenBrowser
`

const installHarness = String.raw`$ErrorActionPreference='Stop'
function Get-Acl { param($LiteralPath)
  $acl=New-Object Security.AccessControl.DirectorySecurity; $acl.SetAccessRuleProtection($true,$false)
  $current=[Security.Principal.WindowsIdentity]::GetCurrent().Name; $system=New-Object Security.Principal.SecurityIdentifier('S-1-5-18')
  $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($current,'FullControl','ContainerInherit,ObjectInherit','None','Allow')))
  $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($system,'FullControl','ContainerInherit,ObjectInherit','None','Allow')))
  $acl
}
function Set-Acl { param($LiteralPath,$AclObject)
  $rules=@($AclObject.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))
  $safe=[ordered]@{protected=[bool]$AclObject.AreAccessRulesProtected;ruleCount=$rules.Count;allFullControl=(@($rules|Where-Object{$_.FileSystemRights -ne 'FullControl'}).Count -eq 0);allAllow=(@($rules|Where-Object{$_.AccessControlType -ne 'Allow'}).Count -eq 0)}
  New-Item -ItemType Directory -Force -Path (Join-Path $env:TEST_ROOT '.tmp')|Out-Null
  [IO.File]::WriteAllText((Join-Path $env:TEST_ROOT '.tmp\acl.safe.json'),($safe|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false))
}
function New-ScheduledTaskAction { param($Execute,$Argument,$WorkingDirectory) [pscustomobject]@{Execute=$Execute;Argument=$Argument;WorkingDirectory=$WorkingDirectory} }
function New-ScheduledTaskTrigger { param([switch]$AtLogOn,$User) [pscustomobject]@{User=$User} }
function New-ScheduledTaskPrincipal { param($UserId,$LogonType,$RunLevel) [pscustomobject]@{UserId=$UserId;LogonType=[string]$LogonType;RunLevel=[string]$RunLevel} }
function New-ScheduledTaskSettingsSet { param([switch]$AllowStartIfOnBatteries,[switch]$DontStopIfGoingOnBatteries,[switch]$StartWhenAvailable,$ExecutionTimeLimit,$RestartCount,$RestartInterval) [pscustomobject]@{RestartCount=$RestartCount;ExecutionTimeLimit=[string]$ExecutionTimeLimit} }
function Register-ScheduledTask { param($TaskName,$Action,$Trigger,$Principal,$Settings,[switch]$Force)
  $countFile=Join-Path $env:TEST_ROOT '.tmp\registered.count'; New-Item -ItemType Directory -Force -Path (Split-Path -Parent $countFile)|Out-Null
  $count=if(Test-Path $countFile){[int](Get-Content $countFile -Raw)}else{0}; [IO.File]::WriteAllText($countFile,[string]($count+1))
  $safe=[ordered]@{taskName=$TaskName;runLevel=$Principal.RunLevel;logonType=$Principal.LogonType;force=[bool]$Force;executeIsWindowsPowerShell=([string]$Action.Execute -like '*\System32\WindowsPowerShell\v1.0\powershell.exe');argumentHasConfig=([string]$Action.Argument -like '*-ConfigFile*');argumentHasIdentity=([string]$Action.Argument -match '900000001|example\.test')}
  [IO.File]::WriteAllText((Join-Path $env:TEST_ROOT '.tmp\registered.safe.json'),($safe|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false))
}
function Start-ScheduledTask { param($TaskName) [IO.File]::WriteAllText((Join-Path $env:TEST_ROOT '.tmp\started.task'),$TaskName) }
& $env:INSTALL_SCRIPT -Provider github -AllowedEmail 'Owner@Example.test' -NodeExecutable $env:FAKE_NODE -StartNow
`

const uninstallHarness = String.raw`$ErrorActionPreference='Stop'
function Get-ScheduledTask { param($TaskName,$ErrorAction) if($env:FAKE_TASK_PRESENT -eq '1'){[pscustomobject]@{TaskName=$TaskName}} }
function Stop-ScheduledTask { param($TaskName,$ErrorAction) [IO.File]::WriteAllText((Join-Path $env:TEST_ROOT '.tmp\task-stopped'),$TaskName) }
function Unregister-ScheduledTask { param($TaskName,[switch]$Confirm) [IO.File]::WriteAllText((Join-Path $env:TEST_ROOT '.tmp\task-unregistered'),$TaskName) }
& $env:UNINSTALL_SCRIPT -StopRuntime
`

const rehearsalReadinessHarness = String.raw`$ErrorActionPreference='Stop'
function Get-Content { throw 'The readiness script must not read private or runtime file contents.' }
function Invoke-WebRequest { param([switch]$UseBasicParsing,[string]$Uri,[int]$TimeoutSec)
  if($Uri -ne 'http://127.0.0.1:3080/'){throw 'Unexpected URL'}
  [pscustomobject]@{StatusCode=200}
}
function Get-NetTCPConnection { param([int]$LocalPort,[string]$State,[object]$ErrorAction)
  if($LocalPort -ne 3080 -or $State -ne 'Listen'){throw 'Unexpected listener query'}
  $address=if($env:FAKE_NON_LOOPBACK -eq '1'){'0.0.0.0'}else{'127.0.0.1'}
  [pscustomobject]@{LocalAddress=$address;LocalPort=3080;OwningProcess=4242}
}
function Get-ScheduledTask { param([string]$TaskName,[object]$ErrorAction) [pscustomobject]@{TaskName=$TaskName} }
function Get-Acl { param([string]$LiteralPath)
  $acl=New-Object Security.AccessControl.DirectorySecurity; $acl.SetAccessRuleProtection($true,$false)
  $current=[Security.Principal.WindowsIdentity]::GetCurrent().Name; $system=New-Object Security.Principal.SecurityIdentifier('S-1-5-18')
  $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($current,'FullControl','ContainerInherit,ObjectInherit','None','Allow')))
  $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($system,'FullControl','ContainerInherit,ObjectInherit','None','Allow')))
  $acl
}
& $env:READINESS_SCRIPT -AsJson -NgrokConfigPath $env:FAKE_NGROK_CONFIG -BackupRoot $env:FAKE_BACKUP_ROOT -LocalAppDataRoot $env:FAKE_LOCAL_APP_DATA
`

const ngrokInstallerHarness = String.raw`$ErrorActionPreference='Stop'
function Invoke-WebRequest { param([switch]$UseBasicParsing,$Uri,$OutFile)
  if([string]$Uri -notlike 'https://bin.equinox.io/*'){throw 'Unexpected download origin'}
  if($env:FAKE_DOWNLOAD_SHOULD_FAIL -eq '1'){throw 'Download should not have been called'}
  [IO.File]::WriteAllText($OutFile,'fake archive')
}
function Expand-Archive { param($LiteralPath,$DestinationPath,[switch]$Force)
  New-Item -ItemType Directory -Force -Path $DestinationPath|Out-Null
  Copy-Item -LiteralPath $env:FAKE_NGROK_SOURCE -Destination (Join-Path $DestinationPath 'ngrok.exe')
}
function Get-AuthenticodeSignature { param($LiteralPath)
  $installed=[IO.Path]::GetFullPath($LiteralPath) -eq [IO.Path]::GetFullPath((Join-Path $env:TEST_ROOT '.tools\ngrok\ngrok.exe'))
  $valid=$env:FAKE_SIGNER_VALID -eq '1' -and -not ($installed -and $env:FAKE_POST_INSTALL_INVALID -eq '1')
  $subject=if($valid){'CN="ngrok, Inc.", O="ngrok, Inc.", C=US'}else{'CN="Unexpected Publisher"'}
  [pscustomobject]@{Status=[System.Management.Automation.SignatureStatus]::Valid;SignerCertificate=[pscustomobject]@{Subject=$subject}}
}
& $env:INSTALLER_SCRIPT
`

describe.skipIf(process.platform !== 'win32')('Windows first-release lifecycle scripts', () => {
  it('inventories only fixed rehearsal targets without reading secrets or mutating state', async () => {
    const root = await createProject('dsh-rehearsal-readiness-')
    const script = join(root, 'scripts', 'Get-CleanInstallRehearsalReadiness.ps1')
    const harness = join(root, 'rehearsal-readiness-harness.ps1')
    const privateConfig = join(root, '.private', 'ngrok-gateway.json')
    const ngrokConfig = join(root, 'local-app-data', 'ngrok', 'ngrok.yml')
    const backupRoot = join(root, 'local-app-data', 'DshRemoteGateway', 'rehearsal-backups', 'fixed')
    await Promise.all([
      copyFile(resolve('scripts', 'Get-CleanInstallRehearsalReadiness.ps1'), script),
      writeFile(harness, rehearsalReadinessHarness, 'utf8'),
      mkdir(dirname(privateConfig), { recursive: true }),
      mkdir(dirname(ngrokConfig), { recursive: true }),
      mkdir(join(root, '.tmp', 'ngrok-supervisor'), { recursive: true }),
      mkdir(join(root, '.tmp', 'ngrok-smoke'), { recursive: true }),
      writeFile(join(root, 'dist', 'index.js'), '', 'utf8'),
      writeFile(join(root, 'dist', 'share-entry.js'), '', 'utf8'),
      writeFile(join(root, '.tools', 'ngrok', 'ngrok.exe'), 'fake tool', 'utf8'),
    ])
    await Promise.all([
      writeFile(privateConfig, 'DO_NOT_READ_PRIVATE_CONFIG', 'utf8'),
      writeFile(ngrokConfig, 'DO_NOT_READ_NGROK_TOKEN', 'utf8'),
    ])
    const env = {
      READINESS_SCRIPT: script, FAKE_NGROK_CONFIG: ngrokConfig, FAKE_BACKUP_ROOT: backupRoot,
      FAKE_LOCAL_APP_DATA: join(root, 'local-app-data'),
    }
    const ready = await runPowerShell(harness, [], env)
    expect(ready.code, ready.stderr).toBe(0)
    const parsed = JSON.parse(ready.stdout) as RehearsalReadinessResult
    expect(parsed).toMatchObject({
      schemaVersion: 1, readOnly: true, requiresExplicitApproval: true, readyForMaintenanceApproval: true,
      checks: {
        dshHttpReady: true, dshListenerInventorySucceeded: true, dshLoopbackOnly: true,
        dshOwningPids: [4242], scheduledTaskPresent: true, privateConfigPresent: true,
        privateAclVerified: true, privateAclExact: true, pathInventorySucceeded: true, ngrokUserConfigPresent: true,
        dependenciesPresent: true, buildPresent: true, fixedScopeVerified: true,
      },
    })
    expect(ready.stdout).not.toContain('DO_NOT_READ')
    expect(await readFile(privateConfig, 'utf8')).toBe('DO_NOT_READ_PRIVATE_CONFIG')
    expect(await readFile(ngrokConfig, 'utf8')).toBe('DO_NOT_READ_NGROK_TOKEN')

    const unsafe = await runPowerShell(harness, [], { ...env, FAKE_NON_LOOPBACK: '1' })
    expect(unsafe.code, unsafe.stderr).toBe(0)
    const unsafeParsed = JSON.parse(unsafe.stdout) as RehearsalReadinessResult
    expect(unsafeParsed.readyForMaintenanceApproval).toBe(false)
    expect(unsafeParsed.checks.dshLoopbackOnly).toBe(false)
    expect(unsafeParsed.warnings.join(' ')).toMatch(/must not proceed/i)
  }, 20_000)

  it('resolves a GitHub username to one immutable numeric provider ID and rejects mismatches', async () => {
    const root = await createProject('dsh-github-identity-')
    const resolver = join(root, 'scripts', 'Resolve-GitHubProviderUserId.ps1')
    const harness = join(root, 'github-identity-harness.ps1')
    await Promise.all([
      copyFile(resolve('scripts', 'Resolve-GitHubProviderUserId.ps1'), resolver),
      writeFile(harness, String.raw`$ErrorActionPreference='Stop'
function Invoke-RestMethod { param($Uri,$Headers,$TimeoutSec)
  if($Uri -ne ('https://api.github.com/users/' + $env:EXPECTED_USERNAME)){throw 'unexpected URL'}
  if($Headers.Accept -ne 'application/vnd.github+json' -or $Headers.'User-Agent' -ne 'dsh-remote-web-gateway-setup' -or $Headers.'X-GitHub-Api-Version' -ne '2026-03-10'){throw 'missing fixed headers'}
  [pscustomobject]@{login=$env:RETURNED_LOGIN;id=$env:RETURNED_ID}
}
$value=& $env:RESOLVER -Username $env:EXPECTED_USERNAME -PassThru
$value|ConvertTo-Json -Compress
`, 'utf8'),
    ])
    const env = {
      RESOLVER: resolver, EXPECTED_USERNAME: 'owner-test', RETURNED_LOGIN: 'Owner-Test', RETURNED_ID: '900000001',
    }
    const resolved = await runPowerShell(harness, [], env)
    expect(resolved.code, resolved.stderr).toBe(0)
    expect(JSON.parse(resolved.stdout) as Record<string, unknown>).toEqual({ login: 'Owner-Test', providerUserId: '900000001' })

    const mismatched = await runPowerShell(harness, [], { ...env, RETURNED_LOGIN: 'different-owner' })
    expect(mismatched.code).not.toBe(0)
    expect(mismatched.stderr).toMatch(/unexpected account record/i)

    const invalidId = await runPowerShell(harness, [], { ...env, RETURNED_ID: 'not-a-number' })
    expect(invalidId.code).not.toBe(0)
    expect(invalidId.stderr).toMatch(/unexpected account record/i)

    const invalidUsername = await runPowerShell(resolver, ['-Username', 'bad--name', '-PassThru'])
    expect(invalidUsername.code).not.toBe(0)
    expect(invalidUsername.stderr).toMatch(/GitHub username must/i)
  }, 20_000)

  it('requires interactive confirmation before installing a username-resolved GitHub identity', async () => {
    const root = await createProject('dsh-github-setup-')
    const scripts = join(root, 'scripts')
    await Promise.all([
      copyFile(resolve('scripts', 'Setup-NgrokGateway.ps1'), join(scripts, 'Setup-NgrokGateway.ps1')),
      copyFile(resolve('scripts', 'Resolve-GitHubProviderUserId.ps1'), join(scripts, 'Resolve-GitHubProviderUserId.ps1')),
      copyFile(resolve('scripts', 'Test-NgrokTool.ps1'), join(scripts, 'Test-NgrokTool.ps1')),
      writeFile(join(scripts, 'Get-NgrokGatewayStatus.ps1'), setupStatusStub, 'utf8'),
      writeFile(join(scripts, 'Install-NgrokGatewayAutostart.ps1'), setupInstallStub, 'utf8'),
      writeFile(join(scripts, 'Stop-NgrokGateway.ps1'), setupStopStub, 'utf8'),
      writeFile(join(scripts, 'Open-NgrokGatewayPage.ps1'), setupOpenStub, 'utf8'),
      writeFile(join(root, 'setup-interactive-harness.ps1'), setupInteractiveIdentityHarness, 'utf8'),
      writeFile(join(root, 'dist', 'index.js'), '', 'utf8'),
      writeFile(join(root, 'dist', 'share-entry.js'), '', 'utf8'),
    ])
    await compileFakeNgrok(root)
    const env = {
      FAKE_SETUP: join(scripts, 'Setup-NgrokGateway.ps1'), FAKE_NODE: process.execPath,
      FAKE_NGROK_CONFIG_OK: '1', FAKE_CONFIRM_IDENTITY: 'no',
    }
    const declined = await runPowerShell(join(root, 'setup-interactive-harness.ps1'), [], env)
    expect(declined.code).not.toBe(0)
    expect(declined.stderr).toMatch(/identity was not confirmed/i)
    expect(existsSync(join(root, '.tmp', 'installed.count'))).toBe(false)

    const accepted = await runPowerShell(join(root, 'setup-interactive-harness.ps1'), [], { ...env, FAKE_CONFIRM_IDENTITY: '1' })
    expect(accepted.code, accepted.stderr).toBe(0)
    expect(accepted.stdout).toContain('GitHub account found: Owner-Test (immutable numeric ID 900000001).')
    expect(JSON.parse(await readFile(join(root, '.tmp', 'install.safe.json'), 'utf8'))).toMatchObject({
      provider: 'github', hasEmail: false, hasUserId: true, userId: '900000001', startNow: true,
    })
  }, 30_000)

  it('fails closed on missing runtime dependencies and installs the frozen lockfile only when explicitly allowed', async () => {
    const root = await createProject('dsh-setup-dependencies-')
    const scripts = join(root, 'scripts')
    const fakeBin = join(root, 'fake-bin')
    await Promise.all([
      copyFile(resolve('scripts', 'Setup-NgrokGateway.ps1'), join(scripts, 'Setup-NgrokGateway.ps1')),
      writeFile(join(scripts, 'Get-NgrokGatewayStatus.ps1'), setupStatusStub, 'utf8'),
      writeFile(join(scripts, 'Install-NgrokGatewayAutostart.ps1'), setupInstallStub, 'utf8'),
      writeFile(join(scripts, 'Stop-NgrokGateway.ps1'), setupStopStub, 'utf8'),
      writeFile(join(scripts, 'Open-NgrokGatewayPage.ps1'), setupOpenStub, 'utf8'),
      copyFile(resolve('scripts', 'Test-NgrokTool.ps1'), join(scripts, 'Test-NgrokTool.ps1')),
      writeFile(join(root, 'setup-harness.ps1'), setupHarness, 'utf8'),
      writeFile(join(root, 'dist', 'index.js'), '', 'utf8'),
      writeFile(join(root, 'dist', 'share-entry.js'), '', 'utf8'),
      mkdir(fakeBin, { recursive: true }),
    ])
    await rm(join(root, 'node_modules'), { recursive: true, force: true })
    await Promise.all([
      writeFile(join(fakeBin, 'pnpm.cmd'), String.raw`@echo off
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0pnpm-fake.ps1" %*
exit /b %ERRORLEVEL%
`, 'utf8'),
      writeFile(join(fakeBin, 'pnpm-fake.ps1'), String.raw`param([string]$Command,[string]$Option)
if($Command -ne 'install' -or $Option -ne '--frozen-lockfile'){exit 9}
$root=(Get-Location).Path
foreach($name in @('http-proxy-3','jose','qrcode')){
  $dir=Join-Path $root ('node_modules\'+$name);New-Item -ItemType Directory -Force -Path $dir|Out-Null
  [IO.File]::WriteAllText((Join-Path $dir 'package.json'),'{}',[Text.UTF8Encoding]::new($false))
}
New-Item -ItemType Directory -Force -Path (Join-Path $root '.tmp')|Out-Null
[IO.File]::WriteAllText((Join-Path $root '.tmp\dependencies-installed'),'frozen-lockfile')
`, 'utf8'),
    ])
    await compileFakeNgrok(root)
    const commonEnv = {
      FAKE_SETUP: join(scripts, 'Setup-NgrokGateway.ps1'), FAKE_NODE: process.execPath,
      FAKE_TASK_PRESENT: '0', FAKE_SETUP_SIGNER_VALID: '1', FAKE_NGROK_CONFIG_OK: '1',
      FAKE_PNPM: join(fakeBin, 'pnpm-fake.ps1'),
    }

    const refused = await runPowerShell(join(root, 'setup-harness.ps1'), [], commonEnv)
    expect(refused.code).not.toBe(0)
    expect(refused.stderr).toMatch(/runtime dependencies are missing/i)
    expect(existsSync(join(root, '.tmp', 'dependencies-installed'))).toBe(false)
    expect(existsSync(join(root, '.tmp', 'installed.count'))).toBe(false)

    const installed = await runPowerShell(join(root, 'setup-harness.ps1'), [], {
      ...commonEnv, FAKE_INSTALL_DEPENDENCIES: '1',
    })
    expect(installed.code, installed.stderr).toBe(0)
    expect(await readFile(join(root, '.tmp', 'dependencies-installed'), 'utf8')).toBe('frozen-lockfile')
    expect(await readFile(join(root, '.tmp', 'installed.count'), 'utf8')).toBe('1')
  }, 30_000)

  it('normalizes legacy UTC process timestamps without weakening PID-reuse checks', async () => {
    const root = await createProject('dsh-process-identity-')
    const helper = join(root, 'scripts', 'ProcessIdentity.ps1')
    const harness = join(root, 'process-identity-harness.ps1')
    await Promise.all([
      copyFile(resolve('scripts', 'ProcessIdentity.ps1'), helper),
      writeFile(harness, String.raw`. $env:IDENTITY_HELPER
$process=Get-Process -Id $PID
$legacy=$process.StartTime.ToUniversalTime().ToString('o')
$current=Format-ProcessStartUtc $process
$stale=[DateTime]::UtcNow.AddHours(-1).ToString("yyyy-MM-dd'T'HH:mm:ss.fffffff'Z'",[Globalization.CultureInfo]::InvariantCulture)
[pscustomobject]@{legacy=(Test-RecordedProcessIdentity $process 'powershell' $legacy);current=(Test-RecordedProcessIdentity $process 'powershell' $current);stale=(Test-RecordedProcessIdentity $process 'powershell' $stale);wrongName=(Test-RecordedProcessIdentity $process 'node' $current);currentEndsZ=$current.EndsWith('Z')}|ConvertTo-Json -Compress
`, 'utf8'),
    ])
    const result = await runPowerShell(harness, [], { IDENTITY_HELPER: helper })
    expect(result.code, result.stderr).toBe(0)
    expect(JSON.parse(result.stdout) as Record<string, unknown>).toEqual({
      legacy: true, current: true, stale: false, wrongName: false, currentEndsZ: true,
    })
  }, 15_000)

  it('fails closed before install, installs once, rejects accidental repeat, and explicitly reconfigures', async () => {
    const root = await createProject('dsh-setup-lifecycle-')
    const scripts = join(root, 'scripts')
    await Promise.all([
      copyFile(resolve('scripts', 'Setup-NgrokGateway.ps1'), join(scripts, 'Setup-NgrokGateway.ps1')),
      writeFile(join(scripts, 'Get-NgrokGatewayStatus.ps1'), setupStatusStub, 'utf8'),
      writeFile(join(scripts, 'Install-NgrokGatewayAutostart.ps1'), setupInstallStub, 'utf8'),
      writeFile(join(scripts, 'Stop-NgrokGateway.ps1'), setupStopStub, 'utf8'),
      writeFile(join(scripts, 'Open-NgrokGatewayPage.ps1'), setupOpenStub, 'utf8'),
      writeFile(join(scripts, 'Install-NgrokTool.ps1'), setupNgrokInstallerStub, 'utf8'),
      copyFile(resolve('scripts', 'Test-NgrokTool.ps1'), join(scripts, 'Test-NgrokTool.ps1')),
      writeFile(join(root, 'setup-harness.ps1'), setupHarness, 'utf8'),
      writeFile(join(root, 'dist', 'index.js'), '', 'utf8'),
      writeFile(join(root, 'dist', 'share-entry.js'), '', 'utf8'),
    ])
    await compileFakeNgrok(root)
    const commonEnv = { FAKE_SETUP: join(scripts, 'Setup-NgrokGateway.ps1'), FAKE_NODE: process.execPath, FAKE_TASK_PRESENT: '0', FAKE_SETUP_SIGNER_VALID: '1' }

    const unconfigured = await runPowerShell(join(root, 'setup-harness.ps1'), [], { ...commonEnv, FAKE_NGROK_CONFIG_OK: '0' })
    expect(unconfigured.code).not.toBe(0)
    expect(unconfigured.stderr).toMatch(/ngrok is not configured/i)
    expect(unconfigured.stdout).toContain('-AsSecureString')
    expect(unconfigured.stdout).toContain('Never put the token inside the quoted prompt text')
    expect(unconfigured.stdout).toContain('.\\scripts\\Setup-NgrokGateway.ps1')
    expect(existsSync(join(root, '.tmp', 'installed.count'))).toBe(false)
    expect(await readFile(join(root, '.tmp', 'dsh-health.checked'), 'utf8')).toBe('loopback-only')

    const untrusted = await runPowerShell(join(root, 'setup-harness.ps1'), [], { ...commonEnv, FAKE_NGROK_CONFIG_OK: '1', FAKE_SETUP_SIGNER_VALID: '0' })
    expect(untrusted.code).not.toBe(0)
    expect(untrusted.stderr).toMatch(/failed Authenticode publisher\/version verification/i)
    expect(existsSync(join(root, '.tmp', 'installed.count'))).toBe(false)

    const first = await runPowerShell(join(root, 'setup-harness.ps1'), [], { ...commonEnv, FAKE_NGROK_CONFIG_OK: '1' })
    expect(first.code, first.stderr).toBe(0)
    expect(await readFile(join(root, '.tmp', 'installed.count'), 'utf8')).toBe('1')
    expect(JSON.parse(await readFile(join(root, '.tmp', 'install.safe.json'), 'utf8'))).toMatchObject({
      provider: 'github', hasEmail: false, hasUserId: true, idle: '8h', maximum: '24h', startNow: true,
    })
    expect(await readFile(join(root, '.tmp', 'open.called'), 'utf8')).toBe('True')

    const repeated = await runPowerShell(join(root, 'setup-harness.ps1'), [], { ...commonEnv, FAKE_NGROK_CONFIG_OK: '1', FAKE_TASK_PRESENT: '1' })
    expect(repeated.code).not.toBe(0)
    expect(repeated.stderr).toMatch(/already installed/i)
    expect(await readFile(join(root, '.tmp', 'installed.count'), 'utf8')).toBe('1')

    const forced = await runPowerShell(join(root, 'setup-harness.ps1'), [], { ...commonEnv, FAKE_NGROK_CONFIG_OK: '1', FAKE_TASK_PRESENT: '1', FAKE_FORCE: '1' })
    expect(forced.code, forced.stderr).toBe(0)
    expect(await readFile(join(root, '.tmp', 'installed.count'), 'utf8')).toBe('2')
    expect(await readFile(join(root, '.tmp', 'setup-stop.called'), 'utf8')).toBe('1')

    const fakeSource = join(root, '.tmp', 'fake-ngrok-source.exe')
    await copyFile(join(root, '.tools', 'ngrok', 'ngrok.exe'), fakeSource)
    await Promise.all([
      rm(join(root, '.tools', 'ngrok', 'ngrok.exe'), { force: true }),
      rm(join(root, '.tmp', 'installed.count'), { force: true }),
    ])
    const installedTool = await runPowerShell(join(root, 'setup-harness.ps1'), [], {
      ...commonEnv, FAKE_NGROK_CONFIG_OK: '1', FAKE_INSTALL_NGROK: '1', FAKE_NGROK_SOURCE: fakeSource,
    })
    expect(installedTool.code, installedTool.stderr).toBe(0)
    expect(await readFile(join(root, '.tmp', 'ngrok-installer.called'), 'utf8')).toBe('verified-stub')
    expect(existsSync(join(root, '.tools', 'ngrok', 'ngrok.exe'))).toBe(true)

    await rm(join(root, '.tmp', 'ngrok-installer.called'), { force: true })
    const replacedTool = await runPowerShell(join(root, 'setup-harness.ps1'), [], {
      ...commonEnv, FAKE_NGROK_CONFIG_OK: '1', FAKE_SETUP_SIGNER_VALID: '0', FAKE_SETUP_TRUST_AFTER_INSTALL: '1',
      FAKE_INSTALL_NGROK: '1', FAKE_NGROK_SOURCE: fakeSource,
    })
    expect(replacedTool.code, replacedTool.stderr).toBe(0)
    expect(await readFile(join(root, '.tmp', 'ngrok-installer.force'), 'utf8')).toBe('True')
  }, 45_000)

  it('refuses an untrusted ngrok binary before probing or starting DSH', async () => {
    const root = await createProject('dsh-ngrok-runtime-trust-')
    await compileFakeNgrok(root)
    const scripts = join(root, 'scripts')
    const start = join(scripts, 'Start-NgrokSmoke.ps1')
    await Promise.all([
      copyFile(resolve('scripts', 'Start-NgrokSmoke.ps1'), start),
      copyFile(resolve('scripts', 'Test-NgrokTool.ps1'), join(scripts, 'Test-NgrokTool.ps1')),
      copyFile(resolve('scripts', 'ProcessIdentity.ps1'), join(scripts, 'ProcessIdentity.ps1')),
      writeFile(join(root, 'runtime-trust-harness.ps1'), String.raw`$ErrorActionPreference='Stop'
function Get-AuthenticodeSignature { param($LiteralPath) [pscustomobject]@{Status=[System.Management.Automation.SignatureStatus]::HashMismatch;SignerCertificate=$null} }
function Invoke-WebRequest { param($Uri) [IO.File]::WriteAllText((Join-Path $env:TEST_ROOT '.tmp\dsh-probed'),'1'); [pscustomobject]@{StatusCode=200} }
& $env:START_SCRIPT -Provider github -AllowedProviderUserId '900000001' -NodeExecutable $env:FAKE_NODE -UpstreamWaitSeconds 0
`, 'utf8'),
      writeFile(join(root, 'dist', 'index.js'), '', 'utf8'),
    ])
    const result = await runPowerShell(join(root, 'runtime-trust-harness.ps1'), [], {
      TEST_ROOT: root, START_SCRIPT: start, FAKE_NODE: process.execPath,
    })
    expect(result.code).not.toBe(0)
    expect(result.stderr).toMatch(/failed Authenticode publisher\/version verification/i)
    expect(existsSync(join(root, '.tmp', 'dsh-probed'))).toBe(false)
  }, 20_000)

  it('installs only an Authenticode-verified ngrok v3 binary from the fixed HTTPS origin', async () => {
    const root = await createProject('dsh-ngrok-installer-')
    await compileFakeNgrok(root)
    const source = join(root, 'fake-source', 'ngrok.exe')
    await mkdir(dirname(source), { recursive: true })
    await copyFile(join(root, '.tools', 'ngrok', 'ngrok.exe'), source)
    await rm(join(root, '.tools', 'ngrok', 'ngrok.exe'), { force: true })
    const scripts = join(root, 'scripts')
    const installer = join(scripts, 'Install-NgrokTool.ps1')
    await Promise.all([
      copyFile(resolve('scripts', 'Install-NgrokTool.ps1'), installer),
      writeFile(join(root, 'ngrok-installer-harness.ps1'), ngrokInstallerHarness, 'utf8'),
    ])
    const env = { TEST_ROOT: root, INSTALLER_SCRIPT: installer, FAKE_NGROK_SOURCE: source, FAKE_NGROK_CONFIG_OK: '1' }

    const wrongSigner = await runPowerShell(join(root, 'ngrok-installer-harness.ps1'), [], { ...env, FAKE_SIGNER_VALID: '0' })
    expect(wrongSigner.code).not.toBe(0)
    expect(wrongSigner.stderr).toMatch(/signer is not ngrok/i)
    expect(existsSync(join(root, '.tools', 'ngrok', 'ngrok.exe'))).toBe(false)

    const corruptInstall = await runPowerShell(join(root, 'ngrok-installer-harness.ps1'), [], {
      ...env, FAKE_SIGNER_VALID: '1', FAKE_POST_INSTALL_INVALID: '1',
    })
    expect(corruptInstall.code).not.toBe(0)
    expect(existsSync(join(root, '.tools', 'ngrok', 'ngrok.exe'))).toBe(false)

    const installed = await runPowerShell(join(root, 'ngrok-installer-harness.ps1'), [], { ...env, FAKE_SIGNER_VALID: '1' })
    expect(installed.code, installed.stderr).toBe(0)
    expect(installed.stdout).toContain('ngrok version 3.99.0')
    expect(existsSync(join(root, '.tools', 'ngrok', 'ngrok.exe'))).toBe(true)

    const reused = await runPowerShell(join(root, 'ngrok-installer-harness.ps1'), [], { ...env, FAKE_SIGNER_VALID: '1', FAKE_DOWNLOAD_SHOULD_FAIL: '1' })
    expect(reused.code, reused.stderr).toBe(0)
    expect(reused.stdout).toContain('already installed')
  }, 35_000)

  it('registers a Limited current-user task without putting identity in its command line', async () => {
    const root = await createProject('dsh-install-lifecycle-')
    const scripts = join(root, 'scripts')
    const install = join(scripts, 'Install-NgrokGatewayAutostart.ps1')
    await Promise.all([
      copyFile(resolve('scripts', 'Install-NgrokGatewayAutostart.ps1'), install),
      writeFile(join(root, 'install-harness.ps1'), installHarness, 'utf8'),
      writeFile(join(root, 'dist', 'share-entry.js'), '', 'utf8'),
    ])
    const env = { TEST_ROOT: root, INSTALL_SCRIPT: install, FAKE_NODE: process.execPath }
    const first = await runPowerShell(join(root, 'install-harness.ps1'), [], env)
    expect(first.code, first.stderr).toBe(0)
    const registered = JSON.parse(await readFile(join(root, '.tmp', 'registered.safe.json'), 'utf8')) as Record<string, unknown>
    expect(registered).toMatchObject({ taskName: 'DSH Remote Web Gateway', runLevel: 'Limited', logonType: 'Interactive', force: true, executeIsWindowsPowerShell: true, argumentHasConfig: true, argumentHasIdentity: false })
    expect(JSON.parse(await readFile(join(root, '.tmp', 'acl.safe.json'), 'utf8'))).toMatchObject({ protected: true, ruleCount: 2, allFullControl: true, allAllow: true })
    expect(await readFile(join(root, '.tmp', 'started.task'), 'utf8')).toBe('DSH Remote Web Gateway')
    const config = JSON.parse(await readFile(join(root, '.private', 'ngrok-gateway.json'), 'utf8')) as Record<string, unknown>
    expect(config).toMatchObject({ provider: 'github', allowedEmail: 'owner@example.test', idleSessionTimeout: '8h', maxSessionDuration: '24h' })

    const second = await runPowerShell(join(root, 'install-harness.ps1'), [], env)
    expect(second.code, second.stderr).toBe(0)
    expect(await readFile(join(root, '.tmp', 'registered.count'), 'utf8')).toBe('2')

    const invalid = await runPowerShell(install, [
      '-Provider', 'github', '-AllowedEmail', 'owner@example.test', '-NodeExecutable', process.execPath,
      '-IdleSessionTimeout', '48h', '-MaxSessionDuration', '24h',
    ], env)
    expect(invalid.code).not.toBe(0)
    expect(invalid.stderr).toMatch(/greater than or equal/i)
    expect(await readFile(join(root, '.tmp', 'registered.count'), 'utf8')).toBe('2')
  }, 30_000)

  it('requests a graceful supervisor stop before cleaning the managed runtime', async () => {
    const root = await createProject('dsh-stop-lifecycle-')
    const scripts = join(root, 'scripts')
    const stop = join(scripts, 'Stop-NgrokGateway.ps1')
    const supervisorState = join(root, '.tmp', 'ngrok-supervisor', 'state.json')
    await mkdir(dirname(supervisorState), { recursive: true })
    await Promise.all([
      copyFile(resolve('scripts', 'Stop-NgrokGateway.ps1'), stop),
      writeFile(supervisorState, '{}', 'utf8'),
      writeFile(join(scripts, 'Stop-NgrokSmoke.ps1'), String.raw`[IO.File]::WriteAllText((Join-Path (Split-Path -Parent $PSScriptRoot) '.tmp\smoke-stop.called'),'1')`, 'utf8'),
    ])

    let observed = false
    const watcher = (async () => {
      const request = join(root, '.tmp', 'ngrok-supervisor', 'stop.requested')
      const deadline = Date.now() + 8_000
      while (Date.now() < deadline) {
        if (existsSync(request)) { observed = true; await rm(supervisorState, { force: true }); return }
        await new Promise(resolveDelay => { setTimeout(resolveDelay, 50) })
      }
    })()
    const result = await runPowerShell(stop, [], {}, 12_000)
    await watcher
    expect(result.code, result.stderr).toBe(0)
    expect(observed).toBe(true)
    expect(await readFile(join(root, '.tmp', 'smoke-stop.called'), 'utf8')).toBe('1')
  }, 15_000)

  it('uninstalls runtime state idempotently and honors WhatIf', async () => {
    const root = await createProject('dsh-uninstall-lifecycle-')
    const scripts = join(root, 'scripts')
    const uninstall = join(scripts, 'Uninstall-NgrokGatewayAutostart.ps1')
    const config = join(root, '.private', 'ngrok-gateway.json')
    const request = join(root, '.tmp', 'ngrok-supervisor', 'session-policy.request.json')
    await Promise.all([mkdir(dirname(config), { recursive: true }), mkdir(dirname(request), { recursive: true })])
    await Promise.all([
      copyFile(resolve('scripts', 'Uninstall-NgrokGatewayAutostart.ps1'), uninstall),
      writeFile(join(root, 'uninstall-harness.ps1'), uninstallHarness, 'utf8'),
      writeFile(join(scripts, 'Stop-NgrokGateway.ps1'), String.raw`[IO.File]::WriteAllText((Join-Path (Split-Path -Parent $PSScriptRoot) '.tmp\runtime-stop.called'),'1')`, 'utf8'),
      writeFile(config, '{"provider":"github"}', 'utf8'),
      writeFile(request, '{"idleSessionTimeout":"8h"}', 'utf8'),
    ])
    const env = { TEST_ROOT: root, UNINSTALL_SCRIPT: uninstall, FAKE_TASK_PRESENT: '1' }
    const first = await runPowerShell(join(root, 'uninstall-harness.ps1'), [], env)
    expect(first.code, first.stderr).toBe(0)
    expect(existsSync(config)).toBe(false)
    expect(existsSync(request)).toBe(false)
    expect(await readFile(join(root, '.tmp', 'runtime-stop.called'), 'utf8')).toBe('1')
    expect(await readFile(join(root, '.tmp', 'task-unregistered'), 'utf8')).toBe('DSH Remote Web Gateway')

    const repeated = await runPowerShell(join(root, 'uninstall-harness.ps1'), [], { ...env, FAKE_TASK_PRESENT: '0' })
    expect(repeated.code, repeated.stderr).toBe(0)

    await Promise.all([mkdir(dirname(config), { recursive: true }), mkdir(dirname(request), { recursive: true })])
    await Promise.all([writeFile(config, '{}', 'utf8'), writeFile(request, '{}', 'utf8')])
    const whatIf = await runPowerShell(uninstall, ['-StopRuntime', '-WhatIf'], {}, 10_000)
    expect(whatIf.code, whatIf.stderr).toBe(0)
    expect(existsSync(config)).toBe(true)
    expect(existsSync(request)).toBe(true)
  }, 25_000)

  it('repairs only the fixed private directory to an exact two-principal DACL', async () => {
    const root = await createProject('dsh-private-acl-repair-')
    const scripts = join(root, 'scripts')
    const repair = join(scripts, 'Repair-NgrokGatewayPrivateAcl.ps1')
    const config = join(root, '.private', 'ngrok-gateway.json')
    await mkdir(dirname(config), { recursive: true })
    await Promise.all([
      copyFile(resolve('scripts', 'Repair-NgrokGatewayPrivateAcl.ps1'), repair),
      writeFile(join(root, 'repair-harness.ps1'), "& $env:REPAIR_SCRIPT -Confirm:$false\n", 'utf8'),
      writeFile(join(root, 'verify-acl.ps1'), String.raw`$acl=[IO.Directory]::GetAccessControl($env:PRIVATE_ROOT)
$rules=@($acl.Access);$current=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value;$system='S-1-5-18'
$sids=@($rules|ForEach-Object{$_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value})
$invalid=@($rules|Where-Object{$_.IsInherited -or $_.AccessControlType -ne 'Allow' -or $_.FileSystemRights -ne 'FullControl' -or $_.InheritanceFlags -ne 'ContainerInherit, ObjectInherit' -or $_.PropagationFlags -ne 'None'})
if(-not $acl.AreAccessRulesProtected -or $rules.Count -ne 2 -or $sids -notcontains $current -or $sids -notcontains $system -or $invalid.Count -ne 0){exit 1}
`, 'utf8'),
      writeFile(config, '{"fake":"preserved"}', 'utf8'),
    ])

    const first = await runPowerShell(join(root, 'repair-harness.ps1'), [], { REPAIR_SCRIPT: repair }, 20_000)
    expect(first.code, first.stderr).toBe(0)
    expect(await readFile(config, 'utf8')).toBe('{"fake":"preserved"}')
    const verified = await runPowerShell(join(root, 'verify-acl.ps1'), [], { PRIVATE_ROOT: dirname(config) }, 10_000)
    expect(verified.code, verified.stderr).toBe(0)

    const repeated = await runPowerShell(join(root, 'repair-harness.ps1'), [], { REPAIR_SCRIPT: repair }, 20_000)
    expect(repeated.code, repeated.stderr).toBe(0)
    expect(await readFile(config, 'utf8')).toBe('{"fake":"preserved"}')
  }, 30_000)
})
