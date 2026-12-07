import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const scratch = join(root, '.aperture-scratch')
const runtime = join(scratch, 'omnisim-dotnet')
const app = join(scratch, 'omnisim-net80/ascom.alpaca.simulators.net80')
const config = join(scratch, 'omnisim-config/ascom')
const isolatedHome = join(scratch, 'omnisim-home')
const appData = join(homedir(), 'Library/Application Support/ascom')
const command = process.argv[2] ?? 'start'
const parsePort = (raw: string | undefined, fallback: number): number => {
  if (!raw) { return fallback }
  const parsed = Number(raw)
  if (!Number.isInteger(parsed) || parsed < 1024 || parsed > 65535) {
    throw new Error(`Invalid APERTURE_SIM_PORT "${raw}". Use an unprivileged loopback port (1024-65535).`)
  }
  return parsed
}
const simPort = parsePort(process.env.APERTURE_SIM_PORT, 32323)
const artifacts = [
  { file: 'omnisim-net80.zip', url: 'https://github.com/ASCOMInitiative/ASCOM.Alpaca.Simulators/releases/download/v0.4.0/ascom.alpaca.simulators.net80.zip', algorithm: 'sha256', hash: '0a2947866812b6a594e253385ea157959d7133fc4d21c755055912665c97ff0d' },
  { file: 'omnisim-dotnet.tar.gz', url: 'https://builds.dotnet.microsoft.com/dotnet/Runtime/8.0.34/dotnet-runtime-8.0.34-osx-arm64.tar.gz', algorithm: 'sha512', hash: '7f0eef5544daafc6e7674f86b2ac5291f59f1a060e5540c74be5f7fe8e76654297e8164e6cdc98e0c7a6bb76d9577578ec5452667077515380e5d45d9214d9d1' },
  { file: 'omnisim-aspnet.tar.gz', url: 'https://builds.dotnet.microsoft.com/dotnet/aspnetcore/Runtime/8.0.34/aspnetcore-runtime-8.0.34-osx-arm64.tar.gz', algorithm: 'sha512', hash: '1000c26c9be655e124678569e53982c84175949caf73da3514b23ed5fd39fe8fd0667d40124c650b6b97698c264bd34c8450055f734fba280f0fb943b4173a09' },
]
const run = (binary: string, args: Array<string>, cwd = root) => {
  const result = spawnSync(binary, args, { cwd, stdio: 'inherit' })
  if (result.status !== 0) { throw new Error(`${binary} failed: ${result.status ?? result.error}`) }
}
const isOurLink = () => lstatSync(appData, { throwIfNoEntry: false })?.isSymbolicLink() && readlinkSync(appData) === config
if (process.platform !== 'darwin' || process.arch !== 'arm64') { throw new Error('This verified launcher supports macOS ARM64 only; do not silently substitute another runtime.') }
if (command === 'cleanup') {
  if (isOurLink()) { unlinkSync(appData); console.log('Removed only APERTURE simulator app-data symlink. Scratch evidence retained.') }
} else if (command === 'prepare') {
  mkdirSync(scratch, { recursive: true })
  artifacts.forEach(artifact => {
    const target = join(scratch, artifact.file)
    if (!existsSync(target)) { run('/usr/bin/curl', ['-fL', '--proto', '=https', '--tlsv1.2', artifact.url, '-o', target]) }
    const actual = createHash(artifact.algorithm).update(readFileSync(target)).digest('hex')
    if (actual !== artifact.hash) { throw new Error(`Checksum mismatch for ${artifact.file}`) }
  })
  mkdirSync(runtime, { recursive: true })
  run('/usr/bin/tar', ['xzf', join(scratch, 'omnisim-dotnet.tar.gz'), '-C', runtime])
  run('/usr/bin/tar', ['xzf', join(scratch, 'omnisim-aspnet.tar.gz'), '-C', runtime])
  if (!existsSync(app)) { run('/usr/bin/unzip', ['-q', join(scratch, 'omnisim-net80.zip'), '-d', join(scratch, 'omnisim-net80')]) }
  console.log('Official OmniSim 0.4.0 and .NET 8.0.34 prepared locally; no server started.')
} else if (command === 'start') {
  const listeners = spawnSync('/usr/sbin/lsof', ['-t', `-iTCP:${simPort}`, '-sTCP:LISTEN'], { encoding: 'utf8' })
  if (listeners.status === 0 && listeners.stdout.trim()) { throw new Error(`Port ${simPort} already has a listener; stop it before changing simulator configuration.`) }
  if (!existsSync(join(runtime, 'dotnet')) || !existsSync(join(app, 'ascom.alpaca.simulators.dll'))) { throw new Error('Run node scripts/aperture-simulator.ts prepare first.') }
  if (lstatSync(appData, { throwIfNoEntry: false }) && !isOurLink()) { throw new Error('Existing ASCOM app-data path is not owned by APERTURE. On macOS, .NET 8 SpecialFolder.ApplicationData resolves the real user Library/Application Support directory regardless of HOME. Refusing to replace or read it.') }
  const profile = (kind: string, values: Array<readonly [string, string]>) => {
    const target = join(config, 'alpaca/ascom-alpaca-simulator', kind, 'v1/instance-0.xml')
    mkdirSync(dirname(target), { recursive: true })
    const previous = existsSync(target) ? readFileSync(target, 'utf8') : ''
    const identity = previous.match(/<Key>UniqueID<\/Key>\s*<Value>([a-f0-9-]+)<\/Value>/i)?.[1]
    const preserved = identity ? [...values, ['UniqueID', identity] as const] : values
    writeFileSync(target, '<?xml version="1.0" encoding="utf-8"?><ArrayOfSettingsPair>' + preserved.map(([key, value]) => `<SettingsPair><Key>${key}</Key><Value>${value}</Value></SettingsPair>`).join('') + '</ArrayOfSettingsPair>')
  }
  profile('server', [['AllowDiscovery', 'False'], ['AllowRemoteAccess', 'False'], ['AutoStartBrowser', 'False'], ['UseSSL', 'False'], ['ServerPort', String(simPort)]])
  profile('filterwheel', [['RegVer', '1'], ['Position', '0'], ['Slots', '6'], ['Time', '1000'], ['ImplementsNames', 'true'], ['ImplementsOffsets', 'true'], ['PreemptMoves', 'false'], ...['V', 'Green', 'Blue', 'Clear', 'Ha', 'OIII', 'LPR', 'Dark'].flatMap((name, i): Array<readonly [string, string]> => [[`FilterNames ${i}`, name], [`FocusOffsets ${i}`, '0'], [`Filter ${i} Color`, 'Gray']])])
  if (!isOurLink()) { symlinkSync(config, appData) }
  const temp = join(scratch, 'omnisim-tmp')
  mkdirSync(temp, { recursive: true })
  mkdirSync(isolatedHome, { recursive: true })
  if ([scratch, homedir()].some(path => /["\\\n]/.test(path))) { throw new Error('Unsupported path characters for sandbox profile') }
  const sandbox = join(scratch, 'omnisim.sb')
  writeFileSync(sandbox, `(version 1)\n(allow default)\n(deny network*)\n(allow network-inbound (local ip "localhost:${simPort}"))\n(allow network-outbound (remote ip "localhost:*"))\n(deny file-write*)\n(allow file-write* (subpath "${scratch}"))\n(allow file-write* (literal "/dev/null"))\n(deny file-read-data (subpath "${homedir()}/.aws") (subpath "${homedir()}/.azure") (subpath "${homedir()}/.config/gcloud") (subpath "${homedir()}/.codex"))\n`)
  console.log(`Starting official simulator on 127.0.0.1:${simPort}; discovery disabled, external network denied. Ctrl+C stops it.`)
  const child = spawnSync('/usr/bin/sandbox-exec', ['-f', sandbox, join(runtime, 'dotnet'), join(app, 'ascom.alpaca.simulators.dll'), `--urls=http://127.0.0.1:${simPort}`], { cwd: app, stdio: 'inherit', env: { HOME: isolatedHome, PATH: '/usr/bin:/bin', TMPDIR: temp, DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_EnableDiagnostics: '0' } })
  process.exitCode = child.status ?? 1
} else { throw new Error('Expected prepare, start or cleanup') }
