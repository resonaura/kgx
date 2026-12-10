import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';

const native = resolve(import.meta.dirname, '../../crates/engine/packages/native');
const target = 'wasm32-unknown-unknown';
const targetDir = resolve(process.env.CARGO_TARGET_DIR ?? join(native, 'target'));
const bindgen = process.env.WASM_BINDGEN ?? 'wasm-bindgen';
const manifest = readFileSync(join(native, 'Cargo.toml'), 'utf8');
const version = /^wasm-bindgen = "=(.+)"$/m.exec(manifest)?.[1];
if (!version) throw new Error('The native Cargo.toml must pin wasm-bindgen.');

const installed = execFileSync(bindgen, ['--version'], { encoding: 'utf8' }).trim();
if (installed !== `wasm-bindgen ${version}`) {
  throw new Error(`Expected wasm-bindgen-cli ${version}, found ${installed}.`);
}

const toolchain = process.env.KGX_WASM_TOOLCHAIN ?? '1.97.1';
const rustc = execFileSync('rustup', ['which', '--toolchain', toolchain, 'rustc'], {
  encoding: 'utf8',
}).trim();
const toolchainBin = dirname(rustc);
const env = {
  ...process.env,
  PATH: [toolchainBin, process.env.PATH].filter(Boolean).join(delimiter),
  RUSTC: rustc,
  // The vendored config is for the threaded build.
  CARGO_ENCODED_RUSTFLAGS: '-C\x1ftarget-feature=+bulk-memory,+mutable-globals',
};
execFileSync(
  join(toolchainBin, 'cargo'),
  [
    'build',
    '--locked',
    '--release',
    '--lib',
    '--no-default-features',
    '--target',
    target,
    '--target-dir',
    targetDir,
  ],
  { cwd: native, env, stdio: 'inherit' },
);
execFileSync(
  bindgen,
  [
    '--target',
    'web',
    '--out-name',
    'kazumigx-web',
    '--out-dir',
    join(native, 'wasm'),
    join(targetDir, target, 'release/kazumigx_native.wasm'),
  ],
  { stdio: 'inherit' },
);
