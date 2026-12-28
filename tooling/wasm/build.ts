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

const threaded = process.env.KGX_WASM_THREADS === '1';
const toolchain = process.env.KGX_WASM_TOOLCHAIN ?? (threaded ? 'nightly' : '1.97.1');
const rustc = execFileSync('rustup', ['which', '--toolchain', toolchain, 'rustc'], {
  encoding: 'utf8',
}).trim();
const toolchainBin = dirname(rustc);
const rustflags = threaded
  ? [
      '-C',
      'target-feature=+atomics,+bulk-memory,+mutable-globals',
      '-C',
      'link-arg=--shared-memory',
      '-C',
      'link-arg=--max-memory=1073741824',
      '-C',
      'link-arg=--import-memory',
      '-C',
      'link-arg=--export=__wasm_init_tls',
      '-C',
      'link-arg=--export=__tls_size',
      '-C',
      'link-arg=--export=__tls_align',
      '-C',
      'link-arg=--export=__tls_base',
    ].join('\x1f')
  : '-C\x1ftarget-feature=+bulk-memory,+mutable-globals';
const env = {
  ...process.env,
  PATH: [toolchainBin, process.env.PATH].filter(Boolean).join(delimiter),
  RUSTC: rustc,
  CARGO_ENCODED_RUSTFLAGS: rustflags,
};
const cargoArgs = [
  'build',
  '--locked',
  '--release',
  '--lib',
  '--no-default-features',
  ...(threaded
    ? ['--features', 'kgx_platform/web-multithreaded', '-Z', 'build-std=std,panic_abort']
    : []),
  '--target',
  target,
  '--target-dir',
  targetDir,
];
execFileSync(join(toolchainBin, 'cargo'), cargoArgs, { cwd: native, env, stdio: 'inherit' });
execFileSync(
  bindgen,
  [
    '--target',
    'web',
    '--out-name',
    'kgx-web',
    '--out-dir',
    join(native, 'wasm'),
    join(targetDir, target, 'release/kgx_native.wasm'),
  ],
  { stdio: 'inherit' },
);
