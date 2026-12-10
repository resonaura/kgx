/*
 * Haus — A thoughtful home.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { createHash, createPrivateKey, createPublicKey, sign as cryptoSign } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { loadProduct, type LegacyProduct } from './product.js';

type LegacyArch = 'x86' | 'x64';
type LegacyTarget = 'xp' | 'win2k' | 'win95';

interface PackageOptions {
  product: LegacyProduct;
  repoRoot: string;
  arch: LegacyArch;
  target: LegacyTarget;
  exePath: string;
  outDir: string;
  baseUrl: string;
  skipVerify: boolean;
  signingKeyPem: string | null;
}

interface ZipEntryRecord {
  name: Buffer;
  crc: number;
  compressed: Buffer;
  uncompressedSize: number;
  offset: number;
}

function parseOptions(argv: string[], defaultRepoRoot: string): PackageOptions {
  // --product and --repo-root decide every other default, so read them first.
  const flag = (name: string) => {
    const index = argv.indexOf(name);
    return index >= 0 ? (argv[index + 1] ?? null) : null;
  };
  const product = loadProduct(flag('--product'));
  const repoRoot = resolve(flag('--repo-root') ?? defaultRepoRoot);
  const layout = product.layout;
  let arch: LegacyArch = 'x86';
  let target: LegacyTarget = 'xp';
  let explicitExe: string | null = null;
  let explicitOutDir: string | null = null;
  let baseUrl = product.releaseBaseUrl;
  let skipVerify = false;
  let signingKeyPem = process.env[product.signingKeyEnv]?.trim() || null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--arch') {
      const next = argv[++i];
      if (next !== 'x86' && next !== 'x64') {
        throw new Error(`Unsupported --arch ${next}; expected x86 or x64`);
      }
      arch = next;
    } else if (arg === '--target') {
      const next = argv[++i];
      if (next !== 'xp' && next !== 'win2k' && next !== 'win95') {
        throw new Error(`Unsupported --target ${next}; expected xp, win2k, or win95`);
      }
      target = next;
    } else if (arg === '--exe') {
      explicitExe = argv[++i] ?? null;
    } else if (arg === '--out-dir') {
      explicitOutDir = argv[++i] ?? null;
    } else if (arg === '--base-url') {
      baseUrl = (argv[++i] ?? baseUrl).replace(/\/+$/, '');
    } else if (arg === '--sign-key') {
      const keyArg = argv[++i] ?? '';
      signingKeyPem = existsSync(keyArg) ? readFileSync(keyArg, 'utf8').trim() : keyArg.trim();
    } else if (arg === '--product' || arg === '--repo-root') {
      i++;
    } else if (arg === '--skip-verify') {
      skipVerify = true;
    } else {
      throw new Error(`Unknown flag: ${arg}`);
    }
  }

  const defaultExe =
    target === 'win95'
      ? resolve(repoRoot, layout.outRoot, `${product.exeBase}-win95.exe`)
      : target === 'win2k'
        ? resolve(repoRoot, layout.outRoot, `${product.exeBase}-win2k.exe`)
        : resolve(
            repoRoot,
            layout.xpTargetDir,
            arch === 'x64' ? 'x86_64-pc-windows-msvc' : 'i686-pc-windows-msvc',
            `release-xp/${product.exeBase}-xp.exe`,
          );
  const exePath = explicitExe ? resolve(explicitExe) : defaultExe;
  const outDir = explicitOutDir
    ? resolve(explicitOutDir)
    : resolve(
        repoRoot,
        layout.outRoot,
        target === 'win95' ? 'dist-win95' : target === 'win2k' ? 'dist-win2k' : `dist-${arch}`,
      );

  return { product, repoRoot, arch, target, exePath, outDir, baseUrl, skipVerify, signingKeyPem };
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let b = 0; b < 8; b++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function collectFiles(root: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(root).sort()) {
    const full = join(root, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...collectFiles(full));
    else out.push(full);
  }
  return out;
}

function writePortableZip(sourceDir: string, zipPath: string): void {
  const files = collectFiles(sourceDir);
  const chunks: Buffer[] = [];
  const records: ZipEntryRecord[] = [];
  let offset = 0;

  for (const filePath of files) {
    const rel = relative(sourceDir, filePath).replaceAll('\\', '/');
    const raw = readFileSync(filePath);
    const compressed = deflateRawSync(raw, { level: 9 });
    const name = Buffer.from(rel, 'utf8');
    const crc = crc32(raw);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0x5421, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(name.length, 26);
    localHeader.writeUInt16LE(0, 28);

    chunks.push(localHeader, name, compressed);
    records.push({ name, crc, compressed, uncompressedSize: raw.length, offset });
    offset += localHeader.length + name.length + compressed.length;
  }

  const centralStart = offset;
  let centralSize = 0;
  for (const rec of records) {
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0x5421, 14);
    cd.writeUInt32LE(rec.crc, 16);
    cd.writeUInt32LE(rec.compressed.length, 20);
    cd.writeUInt32LE(rec.uncompressedSize, 24);
    cd.writeUInt16LE(rec.name.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(rec.offset, 42);
    chunks.push(cd, rec.name);
    centralSize += cd.length + rec.name.length;
  }

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(records.length, 8);
  eocd.writeUInt16LE(records.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(centralStart, 16);
  eocd.writeUInt16LE(0, 20);
  chunks.push(eocd);

  writeFileSync(zipPath, Buffer.concat(chunks));
}

function signEd25519Payload(
  payload: Buffer,
  pem: string,
): { rawSigB64: string; pubkeyB64: string } {
  const priv = createPrivateKey(pem);
  const pubSpki = createPublicKey(priv).export({ type: 'spki', format: 'der' });
  const rawPub = pubSpki.subarray(pubSpki.length - 32);
  const sig = cryptoSign(null, payload, priv);
  return {
    rawSigB64: sig.toString('base64'),
    pubkeyB64: rawPub.toString('base64'),
  };
}

function buildReadme(
  product: LegacyProduct,
  version: string,
  arch: LegacyArch,
  target: LegacyTarget,
  exeName: string,
): string {
  const osNote =
    target === 'win95'
      ? 'Stock Windows 95 RTM (4.00.950) / OSR2 / 98 / 98 SE / ME (Intel Pentium i586, zero OS patches)'
      : target === 'win2k'
        ? 'Windows 2000 SP4 + Update Rollup 1 (x86 i586, no SSE/SSE2 required)'
        : arch === 'x64'
          ? 'Windows XP Professional x64 Edition / Server 2003 x64 / Windows Vista x64 / Windows 7 x64'
          : 'Windows XP SP3 (x86) / Windows Server 2003 / Windows Vista / Windows 7';
  const titleLabel =
    target === 'win95'
      ? 'Windows 95 RTM i586'
      : target === 'win2k'
        ? 'Windows 2000 SP4 i586'
        : `Legacy Windows ${arch}`;
  return [
    `${product.name} ${version} (${titleLabel})`,
    '========================================',
    '',
    `Supported OS: ${osNote}`,
    '',
    ...product.readme.map((line) => line.replaceAll('{exe}', exeName)),
    '',
  ].join('\r\n');
}

function main(): void {
  const scriptDir = import.meta.dirname;
  // Default: the KazumiGX checkout this script lives in (packages/hosts/legacy/build).
  const opts = parseOptions(process.argv.slice(2), resolve(scriptDir, '../../../..'));
  const { product, repoRoot } = opts;

  if (!existsSync(opts.exePath)) {
    throw new Error(`Legacy executable not found at ${opts.exePath}`);
  }

  if (!opts.skipVerify) {
    if (opts.target === 'win95') {
      const check = spawnSync(
        'node',
        [resolve(repoRoot, product.layout.verifyWin95), opts.exePath],
        {
          cwd: repoRoot,
          stdio: 'inherit',
        },
      );
      if (check.status !== 0) {
        throw new Error(`PE Win95 RTM audit failed for ${opts.exePath}`);
      }
    } else {
      const verifyTarget = opts.target === 'win2k' ? 'win2k-i586' : 'xp';
      const isa = opts.target === 'win2k' ? 'ia32' : opts.arch === 'x64' ? 'skip' : 'sse2';
      const check = spawnSync(
        'node',
        [
          resolve(repoRoot, product.layout.verifyXp),
          opts.exePath,
          '--target',
          verifyTarget,
          '--isa-profile',
          isa,
        ],
        { cwd: repoRoot, stdio: 'inherit' },
      );
      if (check.status !== 0) {
        throw new Error(`PE ${verifyTarget} audit failed for ${opts.exePath}`);
      }
    }
  }

  const desktopPkg = JSON.parse(
    readFileSync(resolve(repoRoot, product.layout.versionPackage), 'utf8'),
  ) as { version: string };
  const version = desktopPkg.version;
  const targetKey =
    opts.target === 'win95'
      ? 'windows-x86-win95'
      : opts.target === 'win2k'
        ? 'windows-i586-win2k'
        : opts.arch === 'x64'
          ? 'windows-x86_64'
          : 'windows-x86';
  const exeName =
    opts.target === 'win95'
      ? `${product.exeBase}-win95.exe`
      : opts.target === 'win2k'
        ? `${product.exeBase}-win2k.exe`
        : `${product.exeBase}-xp.exe`;
  const readmeName =
    opts.target === 'win95'
      ? 'README-WIN95.txt'
      : opts.target === 'win2k'
        ? 'README-WIN2K.txt'
        : 'README-XP.txt';
  const suffix =
    opts.target === 'win95'
      ? 'win-x86-win95'
      : opts.target === 'win2k'
        ? 'win-x86-win2k'
        : `win-${opts.arch}-legacy`;

  const stageRoot = join(opts.outDir, product.shortName);
  rmSync(stageRoot, { recursive: true, force: true });
  mkdirSync(join(stageRoot, 'THIRD_PARTY_NOTICES'), { recursive: true });

  copyFileSync(opts.exePath, join(stageRoot, exeName));
  copyFileSync(resolve(repoRoot, 'LICENSE'), join(stageRoot, 'LICENSE'));
  if (existsSync(resolve(repoRoot, 'THIRD_PARTY_NOTICES'))) {
    cpSync(resolve(repoRoot, 'THIRD_PARTY_NOTICES'), join(stageRoot, 'THIRD_PARTY_NOTICES'), {
      recursive: true,
    });
  }
  copyFileSync(
    resolve(repoRoot, product.layout.licenses.engine),
    join(stageRoot, 'THIRD_PARTY_NOTICES', product.layout.engineNotice ?? 'KazumiGX-Apache-2.0.txt'),
  );
  copyFileSync(
    resolve(repoRoot, product.layout.licenses.runtimeApache),
    join(stageRoot, 'THIRD_PARTY_NOTICES', product.layout.runtimeApacheNotice ?? 'KGX-Apache-2.0.txt'),
  );
  copyFileSync(
    resolve(repoRoot, product.layout.licenses.runtimeGpl),
    join(stageRoot, 'THIRD_PARTY_NOTICES', product.layout.runtimeGplNotice ?? 'KGX-GPL-3.0.txt'),
  );
  writeFileSync(
    join(stageRoot, readmeName),
    buildReadme(product, version, opts.arch, opts.target, exeName),
    'utf8',
  );

  const zipName = `${product.zipBase}-${version}-${suffix}.zip`;
  const zipPath = join(opts.outDir, zipName);
  writePortableZip(stageRoot, zipPath);

  const exeBytes = readFileSync(opts.exePath);
  const zipBytes = readFileSync(zipPath);
  const exeSha256 = createHash('sha256').update(exeBytes).digest('hex');
  const zipSha256 = createHash('sha256').update(zipBytes).digest('hex');

  const setupName = `${product.setupBase}-${version}-${suffix}.exe`;
  const setupPath = join(opts.outDir, setupName);
  const nsisProbe = spawnSync('makensis', ['-VERSION'], { encoding: 'utf8' });
  let setupSha256: string | null = null;
  if (nsisProbe.status === 0) {
    const nsisRes = spawnSync(
      'makensis',
      [
        `-DPRODUCT_NAME=${product.name}`,
        `-DPRODUCT_SHORT=${product.shortName}`,
        `-DPRODUCT_PUBLISHER=${product.publisher}`,
        `-DPRODUCT_REG_KEY=${product.registryKey}`,
        `-DPRODUCT_UNINSTALL_ID=${product.uninstallId}`,
        ...(product.previewArgs ? [`-DPRODUCT_PREVIEW_ARGS=${product.previewArgs}`] : []),
        `-DAPP_VERSION=${version}`,
        `-DAPP_ARCH=${opts.arch}`,
        `-DAPP_EXE=${exeName}`,
        `-DAPP_TARGET_LABEL=${
          opts.target === 'win95'
            ? 'Windows 95 RTM'
            : opts.target === 'win2k'
              ? 'Windows 2000 SP4'
              : 'Legacy Windows'
        }`,
        `-DSTAGE_DIR=${stageRoot}`,
        `-DOUT_FILE=${setupPath}`,
        resolve(scriptDir, 'legacy.nsi'),
      ],
      { stdio: 'inherit' },
    );
    if (nsisRes.status !== 0) {
      throw new Error('makensis failed while packaging legacy NSIS installer');
    }
    setupSha256 = createHash('sha256').update(readFileSync(setupPath)).digest('hex');
  }

  let signature = '';
  if (opts.signingKeyPem) {
    const signed = signEd25519Payload(zipBytes, opts.signingKeyPem);
    signature = signed.rawSigB64;
    writeFileSync(join(opts.outDir, 'updater-ed25519.pub.b64'), `${signed.pubkeyB64}\n`, 'utf8');
    writeFileSync(join(opts.outDir, `${zipName}.sig`), `${signed.rawSigB64}\n`, 'utf8');
  }

  const checksumLines = [
    `${exeSha256}  ${exeName}`,
    `${zipSha256}  ${zipName}`,
    ...(setupSha256 ? [`${setupSha256}  ${setupName}`] : []),
  ];
  writeFileSync(join(opts.outDir, 'SHA256SUMS.txt'), `${checksumLines.join('\n')}\n`, 'utf8');

  const manifest = {
    version,
    notes:
      opts.target === 'win95'
        ? `${product.name} Stock Windows 95 RTM (4.00.950 / i586)`
        : opts.target === 'win2k'
          ? `${product.name} Windows 2000 SP4 (i586 no-SSE2)`
          : `${product.name} Legacy Windows (${opts.arch})`,
    pub_date: new Date().toISOString(),
    platforms: {
      [targetKey]: {
        url: `${opts.baseUrl}/${zipName}`,
        signature,
        sha256: zipSha256,
        format: 'zip',
      },
    },
  };
  const manifestFile =
    opts.target === 'win95'
      ? `latest-win95-${opts.arch}.json`
      : opts.target === 'win2k'
        ? `latest-win2k-${opts.arch}.json`
        : `latest-xp-${opts.arch}.json`;
  writeFileSync(join(opts.outDir, manifestFile), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  mkdirSync(dirname(zipPath), { recursive: true });
  console.log(`Packaged ${zipPath} (${(zipBytes.length / (1024 * 1024)).toFixed(2)} MiB)`);
  if (setupSha256) console.log(`Packaged NSIS installer: ${setupPath}`);
  else
    console.log(
      'makensis not installed on host; skipped NSIS .exe generation (legacy.nsi ready).',
    );
}

main();
