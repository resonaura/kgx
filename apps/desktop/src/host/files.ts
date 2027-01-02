/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join as hostJoin } from 'node:path';
import { createValue, type Volume, type VolumesPort } from '@kgx/desktop';
import { createMockFiles, type ProgramFiles } from '@kgx/desktop/mocks';
import { FilesSession } from '@kgx/desktop/programs';
import {
  APPLICATIONS,
  createFakeRecents,
  editorDiskOf,
  mediaBridgeOf,
  openFiles,
  placesOf,
  remembered,
} from '@kgx/yuzu-files';
import {
  createFsSandbox,
  LocalFiles,
  readMounts,
  SandboxedFiles,
  toHostPath,
  type FsSandboxController,
} from '@kgx/yuzu-host/node';
import type { StandPaths } from './paths.js';
import type { StorePort } from '@kgx/desktop';

const SANDBOX_SUBFOLDERS = [
  'Desktop',
  'Documents',
  'Downloads',
  'Music',
  'Pictures',
  'Pictures/Wallpapers',
  'Videos',
  'Notes',
  '.config/yuzuos',
  '.local/share/yuzu',
] as const;

const WELCOME_TEXT = [
  'Welcome to YuzuOS Desktop Dev Stand!',
  '',
  'Sandbox Mode is ON by default:',
  '- Inside this YuzuOS folder, every file operation (create, edit, move, copy, zip, trash, undo) is live on disk.',
  '- Everything outside YuzuOS (your host computer disk & volumes) is browseable in Read-Only mode.',
  '- You can copy files from your host machine into YuzuOS at any time, or disable Sandbox Mode in Settings -> Host & Sandbox.',
  '',
].join('\n');

export interface NativeFilesStack {
  readonly fs: SandboxedFiles;
  readonly local: LocalFiles;
  readonly sandbox: FsSandboxController;
  readonly files: ProgramFiles;
  readonly editorDisk: ReturnType<typeof editorDiskOf>;
  readonly volumes: VolumesPort;
  readonly dispose: () => Promise<void>;
}

async function ensureSandboxSkeleton(sandboxHostRoot: string): Promise<void> {
  await mkdir(sandboxHostRoot, { recursive: true });
  await Promise.all(
    SANDBOX_SUBFOLDERS.map((sub) => mkdir(hostJoin(sandboxHostRoot, sub), { recursive: true })),
  );
  const welcome = hostJoin(sandboxHostRoot, 'Documents', 'Welcome to YuzuOS.txt');
  if (!existsSync(welcome)) {
    await writeFile(welcome, WELCOME_TEXT, 'utf8');
  }
}

async function buildHostVolumes(
  paths: StandPaths,
  sandbox: FsSandboxController,
): Promise<{ readonly port: VolumesPort; readonly refresh: () => Promise<void> }> {
  const volumes = createValue<readonly Volume[]>([]);

  const refresh = async (): Promise<void> => {
    const locked = sandbox.state().enabled;
    const labelSuffix = locked ? ' (Read-Only)' : '';
    const hostLabel = `${hostname() || 'Host Computer'}${labelSuffix}`;
    const list: Volume[] = [
      {
        id: 'host-home',
        name: `Host Home${labelSuffix}`,
        kind: 'disk',
        path: paths.hostHomePosix,
        ejectable: false,
      },
      {
        id: 'host-root',
        name: hostLabel,
        kind: 'disk',
        path: '/',
        ejectable: false,
      },
    ];
    try {
      const mounts = await readMounts();
      for (const m of mounts) {
        if (m.path === paths.sandboxPosixRoot || m.path === paths.hostHomePosix) continue;
        const name = m.path.split('/').filter(Boolean).at(-1) ?? m.path;
        list.push({
          id: `mount:${m.path}`,
          name: `${name}${m.readOnly || locked ? ' (Read-Only)' : ''}`,
          kind:
            m.type === 'cifs' || m.type === 'smbfs' || m.type === 'nfs' ? 'network' : 'removable',
          path: m.path,
          ejectable: false,
        });
      }
    } catch {
      // Ignore mount enumeration failures on restricted systems.
    }
    volumes.set(() => list);
  };

  await refresh();

  const port: VolumesPort = {
    state: volumes.state,
    subscribe: volumes.subscribe,
    mount: async (id) => {
      const found = volumes.state().find((v) => v.id === id);
      return found?.path ?? '/';
    },
    eject: async () => undefined,
    connect: async () => '/',
  };

  return { port, refresh };
}

/**
 * Creates the full cross-platform real filesystem stack with Sandbox Mode ON by default:
 * full R/W inside the YuzuOS sandbox directory, strictly read-only everywhere outside it.
 */
export async function createNativeFilesStack(options: {
  readonly paths: StandPaths;
  readonly sandboxEnabled: boolean;
  readonly onSandboxChange: (enabled: boolean) => void;
  readonly filesStore: StorePort;
  readonly onCopy: (text: string) => void;
  readonly onLaunchApp: (appId: string, files?: readonly string[]) => void;
  readonly onOpenTerminal: (folder: string) => void;
  readonly report: (message: string) => void;
}): Promise<NativeFilesStack> {
  const {
    paths,
    sandboxEnabled,
    onSandboxChange,
    filesStore,
    onCopy,
    onLaunchApp,
    onOpenTerminal,
    report,
  } = options;
  await ensureSandboxSkeleton(paths.sandboxHostRoot);

  const dataPosix = `${paths.sandboxPosixRoot}/.local/share`;
  const local = new LocalFiles({
    home: paths.sandboxPosixRoot,
    data: dataPosix,
    report,
  });

  const sandbox = createFsSandbox({
    root: paths.sandboxPosixRoot,
    extraWritable: [dataPosix],
    enabled: sandboxEnabled,
    onChange: onSandboxChange,
  });

  const fs = new SandboxedFiles(local, sandbox);
  const hostVolumes = await buildHostVolumes(paths, sandbox);
  const unsubSandbox = sandbox.subscribe(() => void hostVolumes.refresh());

  const session = new FilesSession(filesStore);
  const recents = createFakeRecents();
  const builtInApps = [
    { id: 'editor', name: 'Editor', categories: ['Utility'], opens: ['text/*'], system: true },
    {
      id: 'viewer',
      name: 'Viewer',
      categories: ['Graphics'],
      opens: ['image/*', 'video/*', 'application/pdf'],
      system: true,
    },
    { id: 'notes', name: 'Notes', categories: ['Office'], opens: ['text/plain'], system: true },
    { id: 'terminal', name: 'Terminal', categories: ['System'], opens: [], system: true },
  ] as const;

  const preferred = new Map<string, string>();
  const opening = remembered(
    {
      support: { supported: true },
      typeOf: async (path: string) => {
        const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
        if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp'].includes(ext)) return 'image/*';
        if (['mp4', 'mov', 'mkv', 'webm'].includes(ext)) return 'video/*';
        if (ext === 'pdf') return 'application/pdf';
        return 'text/plain';
      },
      appsFor: async (mime: string) => {
        const chosenId = preferred.get(mime);
        const chosen = chosenId ? builtInApps.find((a) => a.id === chosenId) : undefined;
        const defaults =
          mime.startsWith('image/') || mime.startsWith('video/') || mime === 'application/pdf'
            ? [builtInApps[1], builtInApps[0]]
            : [builtInApps[0], builtInApps[2]];
        return chosen ? [chosen, ...defaults.filter((a) => a.id !== chosen.id)] : defaults;
      },
      choose: async (mime: string, appId: string) => {
        preferred.set(mime, appId);
      },
      list: async () => builtInApps,
      open: async (appId, filePaths) => onLaunchApp(appId, filePaths),
    },
    recents,
    report,
  );

  const disk = openFiles({
    fs,
    programs: createMockFiles(),
    opening,
    recents,
    volumes: hostVolumes.port,
    wishes: session.wishes,
    launch: (app) => onLaunchApp(app),
  });

  const files: ProgramFiles = {
    disk,
    places: placesOf(fs.places),
    media: mediaBridgeOf(fs),
    first: APPLICATIONS,
    volumes: hostVolumes.port,
    session,
    onCopy,
    takers: async (selectedPaths) => {
      const first = selectedPaths[0];
      if (!first) return [];
      const info = await fs.stat(first).catch(() => null);
      if (info?.kind === 'folder') return ['terminal'];
      return ['editor', 'viewer'];
    },
    openWith: (app, selectedPaths) => {
      if (app === 'terminal' && selectedPaths[0]) {
        onOpenTerminal(toHostPath(selectedPaths[0]));
      } else {
        onLaunchApp(app, selectedPaths);
      }
    },
  };

  return {
    fs,
    local,
    sandbox,
    files,
    editorDisk: editorDiskOf(fs),
    volumes: hostVolumes.port,
    dispose: async () => {
      unsubSandbox();
      fs.dispose();
      await local.dispose();
    },
  };
}
