/**
 * Runs cargo with the pinned toolchain from rust-toolchain.toml, bypassing any
 * system rustc earlier on PATH, and a shared target directory at the repo root.
 *   node scripts/cargo.ts <crate-dir> <cargo args...>
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const [crateDir, ...args] = process.argv.slice(2);
if (!crateDir || args.length === 0) {
  console.error('usage: node scripts/cargo.ts <crate-dir> <cargo args...>');
  process.exit(2);
}

const channel = /channel\s*=\s*"([^"]+)"/.exec(
  readFileSync(join(root, 'rust-toolchain.toml'), 'utf8'),
)?.[1];
if (!channel) throw new Error('rust-toolchain.toml has no channel');
const rustup = process.env.RUSTUP_HOME ?? join(homedir(), '.rustup');
const host =
  process.platform === 'darwin'
    ? `${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}-apple-darwin`
    : undefined;
const toolchainBin = host ? join(rustup, 'toolchains', `${channel}-${host}`, 'bin') : undefined;

const env = {
  ...process.env,
  CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR ?? join(root, 'target'),
};
if (toolchainBin && existsSync(join(toolchainBin, 'cargo'))) {
  env.PATH = `${toolchainBin}:${env.PATH ?? ''}`;
  env.RUSTC = join(toolchainBin, 'rustc');
}
const result = spawnSync('cargo', args, { cwd: resolve(root, crateDir), env, stdio: 'inherit' });
process.exit(result.status ?? 1);
