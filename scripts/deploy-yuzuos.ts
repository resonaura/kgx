/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Syncs KazumiGX / YuzuOS to a Linux target over SSH/rsync, incrementally rebuilds only changed
 * layers (deps, Rust DRM engine, workspace JS, lockscreen, and `.app` bundles), and optionally
 * restarts the DRM session (`greetd`). Never stores passwords or private keys in git.
 *
 * Target config precedence:
 *   1. CLI flags (`--target`, `--remote-dir`, `--identity`, `--features`, `--service`)
 *   2. Env vars (`YUZU_DEPLOY_TARGET`, `YUZU_DEPLOY_DIR`, `YUZU_DEPLOY_KEY`,
 *      `YUZU_DEPLOY_FEATURES`, `YUZU_DEPLOY_SERVICE`)
 *   3. `~/.config/kgx/deploy.json` (or `YUZU_DEPLOY_CONFIG`)
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const DEFAULT_CONFIG_PATH = join(homedir(), '.config', 'kgx', 'deploy.json');
const REMOTE_PATH = '$HOME/.bun/bin:$HOME/.cargo/bin:$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin';

const RSYNC_EXCLUDES = [
  '.git',
  '.claude',
  '.codex',
  '.gemini',
  '.worktrees',
  '.cache',
  '.DS_Store',
  '.env',
  '.env.*',
  '.turbo',
  '.build',
  'node_modules',
  'target',
  '**/target',
  'dist',
  '**/dist',
  'out',
  '*.node',
  '*.tsbuildinfo',
  '*.log',
  'coverage',
  'playwright-report',
  'test-results',
  'apps/studio/public/fonts/cjk',
  'bindings/**/.venv',
  'bindings/**/__pycache__',
  'bindings/**/.pytest_cache',
  'crates/engine/packages/native/wasm',
  'crates/engine/packages/react/screenshots',
  'examples/**/wear/.gradle',
  'examples/**/wear/build',
] as const;

type TriState = 'auto' | 'on' | 'off';

export interface DeployConfigFile {
  readonly target?: string;
  readonly remoteDir?: string;
  readonly identityFile?: string;
  readonly rustFeatures?: string;
  readonly service?: string;
}

export interface DeployOptions {
  readonly target: string;
  readonly remoteDir: string;
  readonly identityFile?: string;
  readonly rustFeatures: string;
  readonly service: string;
  readonly mode: 'deploy' | 'status' | 'logs';
  readonly logLines: number;
  readonly dryRun: boolean;
  readonly all: boolean;
  readonly sync: boolean;
  readonly install: TriState;
  readonly rust: TriState;
  readonly appleAuthd: TriState;
  readonly js: TriState;
  readonly lock: TriState;
  readonly programs: TriState;
  readonly restart: boolean;
}

export interface BuildPlan {
  readonly install: boolean;
  readonly rust: boolean;
  readonly appleAuthd: boolean;
  readonly js: boolean;
  readonly lock: boolean;
  readonly programs: boolean;
}

const HELP = `Usage: pnpm yuzuos:deploy [options]

Target (falls back to ~/.config/kgx/deploy.json):
  -t, --target <host>      SSH host or alias (e.g. yuzuos-kitty or user@ip)
  --remote-dir <path>      Remote repository directory (default: ~/kgx)
  -i, --identity <path>    SSH private key path (optional if in ~/.ssh/config)
  --features <list>        Cargo features for @kgx/native (default: compositor,drm-backend)
  --service <name>         Systemd display-manager service (default: greetd)

Actions:
  --status                 Show remote YuzuOS processes, binaries, apps, and recent log
  --logs [N]               Tail last N lines of remote drm.log (default: 80)
  --dry-run                Preview rsync diff and build plan without modifying remote
  --all                    Force every build stage (install, rust, js, lock, programs)
  --restart                Restart remote session after build (uses sudo -n, YUZU_SUDO_PASS
                           via stdin, or interactive TTY; clears /run/greetd.run for greetd)

Stage overrides (default: auto-detected from rsync diff):
  --[no-]sync  --[no-]install  --[no-]rust  --[no-]apple-authd  --[no-]js  --[no-]lock  --[no-]programs
`;

const expandHome = (p: string): string =>
  p === '~' ? homedir() : p.startsWith('~/') ? join(homedir(), p.slice(2)) : p;

const shellQuote = (v: string): string => `'${v.replaceAll("'", "'\\''")}'`;

const remoteDirExpr = (dir: string): string =>
  dir === '~'
    ? '"$HOME"'
    : dir.startsWith('~/')
      ? `"$HOME"/${shellQuote(dir.slice(2))}`
      : shellQuote(dir);

function loadConfigFile(configPath: string): DeployConfigFile {
  if (!existsSync(configPath)) return {};
  const parsed: unknown = JSON.parse(readFileSync(configPath, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
  const read = (key: string): string | undefined => {
    const value: unknown = Reflect.get(parsed, key);
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
  };
  return {
    target: read('target'),
    remoteDir: read('remoteDir'),
    identityFile: read('identityFile'),
    rustFeatures: read('rustFeatures'),
    service: read('service'),
  };
}

export function parseArgs(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>> = process.env,
  fileConfig: DeployConfigFile = loadConfigFile(env.YUZU_DEPLOY_CONFIG ?? DEFAULT_CONFIG_PATH),
): DeployOptions | 'help' {
  let target = env.YUZU_DEPLOY_TARGET ?? fileConfig.target ?? '';
  let remoteDir = env.YUZU_DEPLOY_DIR ?? fileConfig.remoteDir ?? '~/kgx';
  let identityFile = env.YUZU_DEPLOY_KEY ?? fileConfig.identityFile;
  let rustFeatures =
    env.YUZU_DEPLOY_FEATURES ?? fileConfig.rustFeatures ?? 'compositor,drm-backend';
  let service = env.YUZU_DEPLOY_SERVICE ?? fileConfig.service ?? 'greetd';
  let mode: DeployOptions['mode'] = 'deploy';
  let logLines = 80;
  let dryRun = false;
  let all = false;
  let sync = true;
  let restart = false;
  const stages: Record<'install' | 'rust' | 'appleAuthd' | 'js' | 'lock' | 'programs', TriState> = {
    install: 'auto',
    rust: 'auto',
    appleAuthd: 'auto',
    js: 'auto',
    lock: 'auto',
    programs: 'auto',
  };

  const take = (flag: string, i: number): string => {
    const next = argv[i + 1];
    if (!next || next.startsWith('-')) throw new Error(`Missing value for ${flag}`);
    return next;
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? '';
    if (arg === '-h' || arg === '--help') return 'help';
    if (arg === '-t' || arg === '--target') {
      target = take(arg, i++);
    } else if (arg === '--remote-dir') {
      remoteDir = take(arg, i++);
    } else if (arg === '-i' || arg === '--identity') {
      identityFile = take(arg, i++);
    } else if (arg === '--features') {
      rustFeatures = take(arg, i++);
    } else if (arg === '--service') {
      service = take(arg, i++);
    } else if (arg === '--status') {
      mode = 'status';
    } else if (arg === '--logs') {
      mode = 'logs';
      if (argv[i + 1] && /^\d+$/.test(argv[i + 1] ?? '')) {
        logLines = Number.parseInt(argv[++i] ?? '80', 10);
      }
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--all') {
      all = true;
    } else if (arg === '--sync' || arg === '--no-sync') {
      sync = arg === '--sync';
    } else if (arg === '--restart' || arg === '--no-restart') {
      restart = arg === '--restart';
    } else if (arg === '--apple-authd' || arg === '--no-apple-authd') {
      stages.appleAuthd = arg === '--apple-authd' ? 'on' : 'off';
    } else {
      const m = /^--(no-)?(install|rust|js|lock|programs)$/.exec(arg);
      if (!m) throw new Error(`Unknown option: ${arg}`);
      stages[m[2] as keyof typeof stages] = m[1] ? 'off' : 'on';
    }
  }

  if (!target) {
    throw new Error(
      'No deploy target specified. Pass --target <ssh-host>, set YUZU_DEPLOY_TARGET, or create ~/.config/kgx/deploy.json.',
    );
  }
  return {
    target,
    remoteDir,
    ...(identityFile ? { identityFile: expandHome(identityFile) } : {}),
    rustFeatures,
    service,
    mode,
    logLines,
    dryRun,
    all,
    sync,
    ...stages,
    restart,
  };
}

/** Extracts repo-relative changed paths from GNU rsync and macOS openrsync `--itemize-changes`. */
export function parseRsyncChanges(output: string): readonly string[] {
  const paths: string[] = [];
  for (const raw of output.split('\n')) {
    const line = raw.trimEnd();
    if (!line) continue;
    if (line.startsWith('*deleting')) {
      const deleted = line.replace(/^\*deleting\s+/, '').trim();
      if (deleted) paths.push(deleted);
      continue;
    }
    const match = /^[<>ch][fdLD]\S{7,9}\s+(.+)$/.exec(line);
    if (match?.[1]) paths.push(match[1].trim());
  }
  return paths;
}

export function computeBuildPlan(
  options: DeployOptions,
  changedPaths: readonly string[],
): BuildPlan {
  const pick = (setting: TriState, detected: boolean): boolean =>
    setting === 'on' ? true : setting === 'off' ? false : options.all || detected;
  const meaningful = changedPaths.filter((path) => !/(^|\/)\._/.test(path));
  const has = (pattern: RegExp): boolean => meaningful.some((path) => pattern.test(path));
  const install = has(/(^|\/)(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml)$/);
  const rust = has(/^crates\/engine\/.*(\.rs|\.wgsl|Cargo\.toml|Cargo\.lock|build\.rs)$/);
  const appleAuthd = has(/^apps\/yuzuos\/(apple-authd|daemons)\//);
  const js = has(
    /^(packages\/|crates\/engine\/packages\/(native\/js|native\/index|react\/)|tsconfig|package\.json)/,
  );
  const lock = has(/^(apps\/yuzuos\/lock\/|apps\/studio\/src\/locker\.tsx$)/);
  const programs = js || has(/^apps\/yuzuos\/(programs|build|src|package\.json|share|bin)\//);
  return {
    install: pick(options.install, install),
    rust: pick(options.rust, rust),
    appleAuthd: pick(options.appleAuthd, appleAuthd),
    js: pick(options.js, js),
    lock: pick(options.lock, lock),
    programs: pick(options.programs, programs),
  };
}

function sshBaseArgs(options: DeployOptions, interactive = false): string[] {
  const args = interactive ? ['-t'] : ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10'];
  if (options.identityFile) args.push('-i', options.identityFile, '-o', 'IdentitiesOnly=yes');
  return args;
}

function runRemote(options: DeployOptions, script: string): number {
  const wrapped = `set -euo pipefail\nexport PATH="${REMOTE_PATH}"\n${script}`;
  const result = spawnSync('ssh', [...sshBaseArgs(options), options.target, 'bash', '-s'], {
    input: wrapped,
    stdio: ['pipe', 'inherit', 'inherit'],
    encoding: 'utf8',
  });
  return result.status ?? 1;
}

function runSudoRemote(options: DeployOptions, command: string): void {
  const dry = spawnSync('ssh', [...sshBaseArgs(options), options.target, `sudo -n ${command}`], {
    stdio: ['ignore', 'inherit', 'pipe'],
    encoding: 'utf8',
  });
  if (dry.status === 0) return;
  const sudoPass = process.env.YUZU_SUDO_PASS;
  if (sudoPass && sudoPass.length > 0) {
    const res = spawnSync(
      'ssh',
      [...sshBaseArgs(options), options.target, `sudo -S -p '' ${command}`],
      { input: `${sudoPass}\n`, stdio: ['pipe', 'inherit', 'inherit'], encoding: 'utf8' },
    );
    if (res.status !== 0) throw new Error(`Remote sudo command failed (exit ${res.status ?? 1})`);
    return;
  }
  const res = spawnSync('ssh', [...sshBaseArgs(options, true), options.target, `sudo ${command}`], {
    stdio: 'inherit',
  });
  if (res.status !== 0) throw new Error(`Remote sudo command failed (exit ${res.status ?? 1})`);
}

function syncWorkspace(options: DeployOptions): readonly string[] {
  const sshCmd = ['ssh', ...sshBaseArgs(options)].map(shellQuote).join(' ');
  const remotePath = options.remoteDir.endsWith('/') ? options.remoteDir : `${options.remoteDir}/`;
  const args = [
    '-az',
    '--delete',
    '--itemize-changes',
    ...(options.dryRun ? ['--dry-run'] : []),
    ...RSYNC_EXCLUDES.flatMap((pattern) => ['--exclude', pattern]),
    '-e',
    sshCmd,
    `${ROOT}/`,
    `${options.target}:${remotePath}`,
  ];
  console.log(
    `\n==> Syncing workspace to ${options.target}:${remotePath}${options.dryRun ? ' (dry-run)' : ''}`,
  );
  const result = spawnSync('rsync', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) throw new Error(`rsync failed with exit code ${result.status ?? 1}`);
  const changed = parseRsyncChanges(result.stdout);
  console.log(`    ${changed.length} path(s) changed`);
  for (const path of changed.slice(0, 25)) console.log(`    • ${path}`);
  if (changed.length > 25) console.log(`    … and ${changed.length - 25} more`);
  return changed;
}

function showStatus(options: DeployOptions): void {
  const dir = remoteDirExpr(options.remoteDir);
  const code = runRemote(
    options,
    `echo "Host: $(hostname) ($(uname -m))"
echo "=== Processes ==="
ps -ef | grep -E "yuzuos|greetd|kgx" | grep -v grep || true
echo "=== Native binary ==="
ls -lh ${dir}/crates/engine/packages/native/*.node 2>/dev/null || echo "(none)"
echo "=== Programs ($(ls -1d ${dir}/apps/yuzuos/dist/programs/*.app 2>/dev/null | wc -l || true)) ==="
ls -1 ${dir}/apps/yuzuos/dist/programs 2>/dev/null || echo "(none)"
echo "=== Recent drm.log ==="
tail -n 25 "$HOME/.local/state/yuzuos/drm.log" 2>/dev/null || echo "(no log)"`,
  );
  if (code !== 0) process.exit(code);
}

function showLogs(options: DeployOptions): void {
  const code = runRemote(
    options,
    `tail -n ${options.logLines} "$HOME/.local/state/yuzuos/drm.log" 2>/dev/null || echo "(no log)"`,
  );
  if (code !== 0) process.exit(code);
}

function buildRemote(options: DeployOptions, plan: BuildPlan): void {
  const dir = remoteDirExpr(options.remoteDir);
  const steps: string[] = [`cd ${dir}`];
  if (plan.install) {
    steps.push(
      `printf '\\n==> [remote] pnpm install\\n'`,
      'pnpm install --frozen-lockfile || pnpm install',
    );
  }
  if (plan.rust) {
    const features = shellQuote(options.rustFeatures);
    steps.push(
      `printf '\\n==> [remote] cargo build --release --features %s\\n' ${features}`,
      `(cd crates/engine/packages/native && nice -n 10 cargo build --release --features ${features} && {
  ARCH=$(uname -m)
  case "$ARCH" in
    x86_64) OUT="kgx-native.linux-x64-gnu.node" ;;
    aarch64) OUT="kgx-native.linux-arm64-gnu.node" ;;
    *) echo "Unsupported arch: $ARCH" >&2; exit 1 ;;
  esac
  cp -f target/release/libkgx_native.so "$OUT.new"
  mv -f "$OUT.new" "$OUT"
  ls -lh "$OUT"
})`,
    );
  }
  if (plan.appleAuthd) {
    steps.push(
      `printf '\\n==> [remote] cargo build --release (yuzu-apple-authd, yuzu-continuityd, yuzu-msgd, yuzu-mirrord, yuzu-mediad, yuzu-tccd, yuzu-stored, yuzu-compatd)\\n'`,
      `(cd apps/yuzuos/apple-authd && nice -n 10 cargo build --release && mkdir -p ../dist/apple && cp -f target/release/yuzu-apple-authd ../dist/apple/yuzu-apple-authd.new && mv -f ../dist/apple/yuzu-apple-authd.new ../dist/apple/yuzu-apple-authd && ls -lh ../dist/apple/yuzu-apple-authd)`,
      `(cd apps/yuzuos/daemons && nice -n 10 cargo build --release --workspace && mkdir -p ../dist/daemons && for bin in yuzu-continuityd yuzu-msgd yuzu-mirrord yuzu-mediad yuzu-tccd yuzu-stored yuzu-compatd; do cp -f "target/release/$bin" "../dist/daemons/$bin.new" && mv -f "../dist/daemons/$bin.new" "../dist/daemons/$bin"; done && cp -f ../src/services/media/lampa-worker.mjs ../dist/daemons/lampa-worker.mjs && ls -lh ../dist/daemons/yuzu-continuityd ../dist/daemons/yuzu-msgd ../dist/daemons/yuzu-mirrord ../dist/daemons/yuzu-mediad ../dist/daemons/yuzu-tccd ../dist/daemons/yuzu-stored ../dist/daemons/yuzu-compatd ../dist/daemons/lampa-worker.mjs)`,
    );
  }
  if (plan.js) {
    steps.push(
      `printf '\\n==> [remote] building @kgx/yuzuos workspace dependencies\\n'`,
      'pnpm engine:js && pnpm exec turbo run build --concurrency=2 --filter=@kgx/yuzuos... --filter=@kgx/renderer-dom... --filter=!@kgx/native --filter=!@kgx/react --filter=!@kgx/renderer-mobile --only',
    );
  }
  if (plan.lock) {
    steps.push(
      `printf '\\n==> [remote] make -C apps/yuzuos/lock all\\n'`,
      'make -C apps/yuzuos/lock all',
    );
  }
  if (plan.programs) {
    steps.push(
      `printf '\\n==> [remote] pnpm --filter @kgx/yuzuos run build:programs\\n'`,
      'pnpm --filter @kgx/yuzuos run build:programs',
    );
  }
  if (steps.length === 1) {
    console.log('\n==> No remote build steps needed.');
    return;
  }
  const code = runRemote(options, steps.join('\n'));
  if (code !== 0) throw new Error(`Remote build failed with exit code ${code}`);
}

function restartSession(options: DeployOptions): void {
  if (!/^[a-zA-Z0-9@._-]+$/.test(options.service)) {
    throw new Error(`Invalid systemd service name: ${options.service}`);
  }
  console.log(`\n==> Restarting ${options.service} on ${options.target}`);
  const cmd =
    options.service === 'greetd'
      ? `sh -c 'rm -f /run/greetd.run && systemctl restart greetd'`
      : `systemctl restart ${options.service}`;
  runSudoRemote(options, cmd);
  const code = runRemote(
    options,
    `sleep 3
echo "=== Active YuzuOS processes ==="
ps -ef | grep -E "apps/yuzuos/(bin|src)|dist/lock/guard" | grep -v grep || true
echo "=== Boot tail of drm.log ==="
tail -n 25 "$HOME/.local/state/yuzuos/drm.log" 2>/dev/null || true`,
  );
  if (code !== 0) throw new Error(`Post-restart verification failed (exit ${code})`);
}

function main(): void {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed === 'help') {
    console.log(HELP);
    return;
  }
  if (parsed.mode === 'status') return showStatus(parsed);
  if (parsed.mode === 'logs') return showLogs(parsed);

  const changed = parsed.sync ? syncWorkspace(parsed) : [];
  const plan = computeBuildPlan(parsed, changed);
  console.log(
    `\n==> Plan: install=${plan.install} rust=${plan.rust} appleAuthd=${plan.appleAuthd} js=${plan.js} lock=${plan.lock} programs=${plan.programs} restart=${parsed.restart}`,
  );
  if (parsed.dryRun) return;
  buildRemote(parsed, plan);
  if (parsed.restart) restartSession(parsed);
  else console.log('\n==> Done. Pass --restart to restart the remote session.');
}

if (import.meta.main) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
