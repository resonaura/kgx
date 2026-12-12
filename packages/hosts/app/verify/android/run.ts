/* SPDX-License-Identifier: Apache-2.0. */
import { createServer, type ServerResponse } from 'node:http';
import { readFile, writeFile, mkdir, symlink, mkdtemp } from 'node:fs/promises';
import { stripTypeScriptTypes, createRequire } from 'node:module';
import { join, resolve, dirname } from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { parseIdentity, readIconSources } from '@kgx/identity';

const root = process.argv[2];
if (!root) throw new Error('Pass the task-owned native artifact directory.');
await mkdir(root, { recursive: true, mode: 0o700 });
const packageRoot = resolve(import.meta.dirname, '../..');
const require = createRequire(import.meta.url);
const project = await mkdtemp(join(root, 'project-'));
const secret = crypto.randomUUID();
const queue: { id: number; op: string }[] = [];
const waiting = new Set<ServerResponse>();
const results: unknown[] = [];
const events: unknown[] = [];
const revision = execFileSync('git', ['rev-parse', 'HEAD'], {
  cwd: packageRoot,
  encoding: 'utf8',
}).trim();
let writing = Promise.resolve();
let nextId = 0;
const send = (response: ServerResponse, value: unknown) => {
  response.writeHead(200, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(value));
};
const server = createServer(async (request, response) => {
  try {
    if (request.headers.authorization !== `Bearer ${secret}`) {
      response.writeHead(403);
      response.end();
      return;
    }
    if (request.url === '/next') {
      const job = queue.shift();
      if (job) {
        send(response, job);
        return;
      }
      waiting.add(response);
      const timeout = setTimeout(() => {
        waiting.delete(response);
        send(response, null);
      }, 5000);
      response.once('close', () => {
        clearTimeout(timeout);
        waiting.delete(response);
      });
      return;
    }
    if (request.url === '/state') {
      send(response, { revision, results, events });
      return;
    }
    const parts: Buffer[] = [];
    let size = 0;
    for await (const part of request) {
      size += part.length;
      if (size > 65536) throw new Error('Native control body too large');
      parts.push(part);
    }
    const value: unknown = JSON.parse(Buffer.concat(parts).toString('utf8'));
    if (request.url === '/command') {
      const op: unknown = value && typeof value === 'object' ? Reflect.get(value, 'op') : undefined;
      if (typeof op !== 'string') throw new Error('Missing operation.');
      const job = { id: ++nextId, op };
      const target = waiting.values().next().value;
      if (target) {
        waiting.delete(target);
        send(target, job);
      } else queue.push(job);
      send(response, { id: job.id });
      return;
    }
    if (request.url === '/result') results.push(value);
    else if (request.url === '/event') events.push(value);
    else throw new Error('Unknown native control route.');
    const record = () =>
      writeFile(join(root, 'results.json'), JSON.stringify({ revision, results, events }, null, 2));
    const recorded = writing.then(record, record);
    writing = recorded;
    await recorded;
    send(response, { ok: true });
  } catch (error) {
    console.error(error);
    if (!response.headersSent) response.writeHead(500);
    response.end();
  }
});
await new Promise<void>((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
});
const address = server.address();
if (!address || typeof address === 'string') throw new Error('No native control port.');
const url = `http://127.0.0.1:${address.port}`;
const reservation = createServer();
await new Promise<void>((resolve, reject) => {
  reservation.once('error', reject);
  reservation.listen(0, '127.0.0.1', resolve);
});
const reserved = reservation.address();
if (!reserved || typeof reserved === 'string') throw new Error('No Metro port.');
const metroPort = reserved.port;
await new Promise<void>((resolve) => reservation.close(() => resolve()));
await mkdir(join(project, 'node_modules', '@kgx'), { recursive: true });
const dependencies: Record<string, string> = {};
for (const name of [
  'expo',
  'react',
  'react-native',
  'expo-clipboard',
  'expo-secure-store',
  'expo-file-system',
  'expo-document-picker',
  'expo-notifications',
]) {
  const metadata: unknown = JSON.parse(
    await readFile(require.resolve(`${name}/package.json`), 'utf8'),
  );
  const version: unknown =
    metadata && typeof metadata === 'object' && Reflect.get(metadata, 'version');
  if (typeof version !== 'string') throw new Error(`Missing installed version of ${name}.`);
  dependencies[name] = version;
  await symlink(
    join(packageRoot, 'node_modules', name),
    join(project, 'node_modules', name),
    'dir',
  );
}
await symlink(packageRoot, join(project, 'node_modules', '@kgx', 'app'), 'dir');
const icons = await readIconSources(
  project,
  parseIdentity({
    name: 'KazumiGX native verification',
    id: 'dev.kgx.nativeprobe',
  }),
);
await writeFile(join(project, 'icon.png'), icons.png);
await writeFile(
  join(project, 'package.json'),
  JSON.stringify({
    name: 'kgx-native-verification',
    private: true,
    version: '1.0.0',
    main: 'app.js',
    dependencies,
  }),
);
await writeFile(
  join(project, 'app.json'),
  JSON.stringify({
    expo: {
      name: 'KazumiGX native verification',
      slug: 'kgx-native-verification',
      sdkVersion: '58.0.0',
      icon: './icon.png',
      android: { package: 'dev.kgx.nativeprobe' },
    },
  }),
);
await writeFile(
  join(project, 'metro.config.cjs'),
  `const {getDefaultConfig}=require('expo/metro-config');\nconst config=getDefaultConfig(__dirname);\nconfig.watchFolders=[${JSON.stringify(resolve(packageRoot, '../../..'))}];\nconfig.resolver.nodeModulesPaths=[${JSON.stringify(join(packageRoot, 'node_modules'))}];\nmodule.exports=config;\n`,
);
const source = await readFile(join(import.meta.dirname, 'app.ts'), 'utf8');
await writeFile(
  join(project, 'app.js'),
  stripTypeScriptTypes(
    source
      .replace("'KGX_CONTROL_URL'", JSON.stringify(url))
      .replace("'KGX_CONTROL_TOKEN'", JSON.stringify(secret)),
  ),
);
await writeFile(
  join(root, 'control.json'),
  JSON.stringify({
    url,
    token: secret,
    project,
    metroPort,
    revision,
    fixtureHash: createHash('sha256').update(source).digest('hex'),
  }),
  { mode: 0o600 },
);
console.log(`Native control listening on port ${address.port}; task project: ${project}`);
const cli = join(dirname(require.resolve('expo/package.json')), 'bin', 'cli');
const child = spawn(
  process.execPath,
  [cli, 'start', project, '--go', '--localhost', '--port', String(metroPort), '--max-workers', '2'],
  {
    cwd: packageRoot,
    stdio: 'inherit',
    detached: process.platform !== 'win32',
    env: { ...process.env, CI: '1' },
  },
);
let stopping = false;
const stop = () => {
  stopping = true;
  if (child.pid) {
    try {
      if (process.platform === 'win32') child.kill('SIGTERM');
      else process.kill(-child.pid, 'SIGTERM');
    } catch (error) {
      if (!(error instanceof Error) || Reflect.get(error, 'code') !== 'ESRCH') throw error;
    }
  }
  for (const response of waiting) response.end();
  server.close();
};
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
child.once('error', (error) => {
  console.error(error);
  stop();
  process.exitCode = 1;
});
child.once('exit', (code) => {
  process.exitCode ??= stopping ? 0 : (code ?? 1);
  server.close();
});
