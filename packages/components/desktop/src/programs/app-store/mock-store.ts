/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../core/value.js';
import { CURATED_APPS, SEED_REVIEWS } from './catalog-data.js';
import type {
  DistroFamily,
  InstallProgressEvent,
  OsUpdateItem,
  OsUpdateState,
  PackageSource,
  RatingSummary,
  SoftwareUpdatePort,
  StoreApp,
  StoreDistroInfo,
  StoreProvider,
  StoreReview,
  YuzuChannel,
} from './types.js';

const DISTRO_PRESETS: Readonly<Record<DistroFamily, StoreDistroInfo>> = {
  arch: {
    id: 'cachyos',
    name: 'CachyOS',
    prettyName: 'CachyOS Linux (YuzuOS Session)',
    versionId: 'rolling',
    family: 'arch',
    declarativeSafe: false,
    hasFlatpak: true,
    hasFlathubUser: true,
    hasPackagekit: false,
    hasFwupd: true,
    nativeManager: 'pacman',
    aurHelper: 'paru',
    defaultSource: 'flatpak',
  },
  nixos: {
    id: 'nixos',
    name: 'NixOS',
    prettyName: 'NixOS 25.05 (Declarative-Safe Mode)',
    versionId: '25.05',
    family: 'nixos',
    declarativeSafe: true,
    hasFlatpak: true,
    hasFlathubUser: true,
    hasPackagekit: false,
    hasFwupd: true,
    nativeManager: 'nix',
    aurHelper: null,
    defaultSource: 'flatpak',
  },
  fedora: {
    id: 'fedora',
    name: 'Fedora',
    prettyName: 'Fedora Workstation 43',
    versionId: '43',
    family: 'fedora',
    declarativeSafe: false,
    hasFlatpak: true,
    hasFlathubUser: true,
    hasPackagekit: true,
    hasFwupd: true,
    nativeManager: 'dnf5',
    aurHelper: null,
    defaultSource: 'flatpak',
  },
  'debian-ubuntu': {
    id: 'ubuntu',
    name: 'Ubuntu',
    prettyName: 'Ubuntu 26.04 LTS',
    versionId: '26.04',
    family: 'debian-ubuntu',
    declarativeSafe: false,
    hasFlatpak: true,
    hasFlathubUser: true,
    hasPackagekit: true,
    hasFwupd: true,
    nativeManager: 'apt',
    aurHelper: null,
    defaultSource: 'flatpak',
  },
  'open-suse': {
    id: 'opensuse-tumbleweed',
    name: 'openSUSE',
    prettyName: 'openSUSE Tumbleweed',
    versionId: 'rolling',
    family: 'open-suse',
    declarativeSafe: false,
    hasFlatpak: true,
    hasFlathubUser: true,
    hasPackagekit: true,
    hasFwupd: true,
    nativeManager: 'zypper',
    aurHelper: null,
    defaultSource: 'flatpak',
  },
  void: {
    id: 'void',
    name: 'Void Linux',
    prettyName: 'Void Linux',
    versionId: 'rolling',
    family: 'void',
    declarativeSafe: false,
    hasFlatpak: true,
    hasFlathubUser: true,
    hasPackagekit: false,
    hasFwupd: false,
    nativeManager: 'xbps',
    aurHelper: null,
    defaultSource: 'flatpak',
  },
  alpine: {
    id: 'alpine',
    name: 'Alpine Linux',
    prettyName: 'Alpine Linux 3.22',
    versionId: '3.22',
    family: 'alpine',
    declarativeSafe: false,
    hasFlatpak: true,
    hasFlathubUser: true,
    hasPackagekit: false,
    hasFwupd: false,
    nativeManager: 'apk',
    aurHelper: null,
    defaultSource: 'flatpak',
  },
  immutable: {
    id: 'bazzite',
    name: 'Bazzite',
    prettyName: 'Bazzite Atomic Desktop',
    versionId: '43',
    family: 'immutable',
    declarativeSafe: true,
    hasFlatpak: true,
    hasFlathubUser: true,
    hasPackagekit: false,
    hasFwupd: true,
    nativeManager: 'rpm-ostree',
    aurHelper: null,
    defaultSource: 'flatpak',
  },
  unknown: {
    id: 'linux',
    name: 'Linux',
    prettyName: 'YuzuOS Linux',
    versionId: '2026',
    family: 'unknown',
    declarativeSafe: false,
    hasFlatpak: true,
    hasFlathubUser: true,
    hasPackagekit: false,
    hasFwupd: true,
    nativeManager: null,
    aurHelper: null,
    defaultSource: 'flatpak',
  },
};

const SEED_OS_UPDATES: readonly OsUpdateItem[] = [
  {
    id: 'kernel:linux-6.13.4',
    name: 'Linux Kernel 6.13.4 (YuzuOS Low-Latency)',
    category: 'kernel',
    currentVersion: '6.13.1-yuzu',
    newVersion: '6.13.4-yuzu',
    sizeBytes: 148_000_000,
    summary:
      'Improved Landlock ABI v5 enforcement, USB4/Thunderbolt power fixes & sched_ext tuning.',
    changelog:
      '• Landlock LSM ABI v5 scoped IPC enforcement for yuzu-tccd\n• AMD/Intel DRM atomic modeset latency reduction\n• Wi-Fi 7 MLO stability fixes',
    requiresRestart: true,
    source: 'System Package Manager',
  },
  {
    id: 'driver:mesa-25.1',
    name: 'Mesa Vulkan & GPU Drivers (RADV / ANV / NVK)',
    category: 'driver',
    currentVersion: '25.0.2',
    newVersion: '25.1.0',
    sizeBytes: 86_400_000,
    summary: 'Faster WGSL / Vulkan pipeline cache & zero-copy DMA-BUF video decode.',
    changelog:
      '• 18% faster Liquid Glass shader compilation on Intel Xe & RDNA3\n• Vulkan video H.265/AV1 decode fixes for Unified Media Player',
    requiresRestart: true,
    source: 'System Package Manager',
  },
  {
    id: 'driver:linux-firmware-wifi',
    name: 'Wi-Fi & Bluetooth Radio Firmware Pack',
    category: 'driver',
    currentVersion: '20261110',
    newVersion: '20261228',
    sizeBytes: 42_100_000,
    summary: 'Updated Intel AX210/BE200 and MediaTek Wi-Fi + BLE Handoff radio blobs.',
    changelog: '• Lower BLE advertising wake latency for YuzuOS Continuity & AirPods switching',
    requiresRestart: false,
    source: 'System Package Manager',
  },
  {
    id: 'fwupd:system-uefi',
    name: 'System UEFI & Embedded Controller Firmware',
    category: 'firmware',
    currentVersion: '01.14.00',
    newVersion: '01.15.02',
    sizeBytes: 19_200_000,
    summary: 'LVFS / fwupd capsule update addressing USB-C PD charging and S0ix deep sleep.',
    changelog:
      '• Reduces idle overnight battery drain in S0ix suspend\n• Signed LVFS capsule verified via fwupd',
    requiresRestart: true,
    source: 'fwupd (LVFS)',
  },
];

function summarize(reviews: readonly StoreReview[]): RatingSummary {
  const stars: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let sum = 0;
  for (const r of reviews) {
    const clamped = Math.max(1, Math.min(5, Math.round(r.rating)));
    stars[clamped - 1] = (stars[clamped - 1] ?? 0) + 1;
    sum += clamped;
  }
  const total = reviews.length;
  const average = total === 0 ? 0 : Math.round((sum / total) * 10) / 10;
  return { average, total, stars };
}

export interface MockStoreBundle {
  readonly store: StoreProvider;
  readonly softwareUpdates: SoftwareUpdatePort;
}

/**
 * Browser Testbench `MockStoreProvider` & `SoftwareUpdatePort`.
 * Used strictly in Browser Testbench mode — real Linux ALWAYS uses live `yuzu-stored`.
 */
export function createMockStoreProvider(
  options: {
    readonly initialDistro?: DistroFamily;
    readonly onLaunchApp?: (appId: string) => void;
  } = {},
): MockStoreBundle {
  let distro: StoreDistroInfo = DISTRO_PRESETS[options.initialDistro ?? 'arch'];
  let channel: YuzuChannel = 'stable';
  let repoUrl = 'https://repo.yuzuos.org';
  let catalog: StoreApp[] = [...CURATED_APPS];
  const reviewsByApp = new Map<string, StoreReview[]>(
    Object.entries(SEED_REVIEWS).map(([id, list]) => [id, [...list]]),
  );

  const osState = createValue<OsUpdateState>({
    distro,
    channel,
    automaticChecks: true,
    lastCheckedAt: Date.now() - 12 * 60_000,
    checking: false,
    installing: false,
    progress: 0,
    statusMessage: `${SEED_OS_UPDATES.length} system updates available.`,
    requiresRestart: true,
    declarativeRebuildCommand: null,
    updates: [...SEED_OS_UPDATES],
  });

  const syncOsDistro = (): void => {
    osState.set((prev) => ({
      ...prev,
      distro,
      channel,
      declarativeRebuildCommand:
        distro.family === 'nixos'
          ? 'sudo nixos-rebuild switch --upgrade'
          : distro.family === 'immutable'
            ? 'rpm-ostree upgrade'
            : null,
      statusMessage:
        distro.family === 'nixos'
          ? 'NixOS declarative mode active — run nixos-rebuild to apply OS updates.'
          : prev.updates.length === 0
            ? `${distro.prettyName} is up to date.`
            : `${prev.updates.length} system update(s) available.`,
    }));
  };

  const simulateTransfer = async (
    appId: string,
    source: PackageSource,
    verb: 'installing' | 'updating',
    onProgress: (ev: InstallProgressEvent) => void,
  ): Promise<void> => {
    const steps: readonly [number, string, string][] = [
      [
        0.12,
        'prepare',
        `Verifying ${source === 'yuzu-repo' ? 'Ed25519 signature' : 'Flathub remote'}…`,
      ],
      [0.36, 'downloading', 'Downloading package layers…'],
      [0.64, 'compositing', 'Compositing Liquid Glass squircle icon…'],
      [0.88, verb, 'Projecting ~/Applications bundle…'],
    ];
    for (const [progress, phase, message] of steps) {
      onProgress({ appId, source, phase, progress, message, done: false });
      await new Promise((r) => setTimeout(r, 170));
    }
    onProgress({ appId, source, phase: 'done', progress: 1, message: 'Ready', done: true });
  };

  const store: StoreProvider = {
    mode: 'mock-testbench',
    distro: async () => distro,
    listCatalog: async () => catalog,
    search: async (query) => {
      const q = query.trim().toLowerCase();
      if (!q) return catalog;
      return catalog.filter(
        (app) =>
          app.name.toLowerCase().includes(q) ||
          app.subtitle.toLowerCase().includes(q) ||
          app.publisher.toLowerCase().includes(q) ||
          app.categories.some((c) => c.toLowerCase().includes(q)) ||
          app.id.toLowerCase().includes(q),
      );
    },
    getDetails: async (appId) => catalog.find((a) => a.id === appId) ?? null,
    getReviews: async (appId) => {
      const list = reviewsByApp.get(appId) ?? [];
      return { reviews: list, summary: summarize(list) };
    },
    submitReview: async (input) => {
      const created: StoreReview = {
        id: `yuzu-rev-${Date.now()}`,
        appId: input.appId,
        author: input.author || 'YuzuOS User',
        rating: Math.max(1, Math.min(5, Math.round(input.rating))),
        summary: input.summary,
        description: input.description,
        date: new Date().toISOString().slice(0, 10),
        source: 'YuzuOS Community',
        version: input.version,
      };
      const prev = reviewsByApp.get(input.appId) ?? [];
      reviewsByApp.set(input.appId, [created, ...prev]);
      return created;
    },
    install: async (appId, source, onProgress) => {
      const resolved = source === 'auto' ? distro.defaultSource : source;
      await simulateTransfer(appId, resolved, 'installing', onProgress);
      catalog = catalog.map((app) =>
        app.id === appId
          ? {
              ...app,
              installed: true,
              updateAvailable: null,
              bundlePath: `~/Applications/${app.name}.app`,
            }
          : app,
      );
    },
    update: async (appId, source, onProgress) => {
      await simulateTransfer(appId, source, 'updating', onProgress);
      catalog = catalog.map((app) =>
        app.id === appId
          ? {
              ...app,
              installed: true,
              version: app.updateAvailable ?? app.version,
              updateAvailable: null,
            }
          : app,
      );
    },
    remove: async (appId) => {
      catalog = catalog.map((app) =>
        app.id === appId
          ? { ...app, installed: false, updateAvailable: null, bundlePath: null }
          : app,
      );
    },
    openApp: async (appId) => {
      options.onLaunchApp?.(appId);
    },
    getChannel: async () => ({ channel, repoUrl }),
    setChannel: async (next, nextUrl) => {
      channel = next;
      if (nextUrl !== undefined) repoUrl = nextUrl;
      syncOsDistro();
      return { channel, repoUrl };
    },
    getNixSnippet: async (appId, flatpakId, nixAttr) => {
      const fp = flatpakId ?? appId;
      return {
        appId,
        flatpakSnippet: `# Add to your NixOS / Home Manager configuration (nix-flatpak):\nservices.flatpak.packages = [\n  "${fp}"\n];`,
        configurationNixSnippet: nixAttr
          ? `# Add to /etc/nixos/configuration.nix (never mutated by YuzuOS):\nenvironment.systemPackages = with pkgs; [\n  ${nixAttr}\n];`
          : `# Enable Flatpak declaratively in /etc/nixos/configuration.nix:\nservices.flatpak.enable = true;\n# flatpak install --user flathub ${fp}`,
        profileCommand: nixAttr ? `nix profile install nixpkgs#${nixAttr}` : null,
      };
    },
    setSimulatedDistro: async (family) => {
      distro = DISTRO_PRESETS[family] ?? DISTRO_PRESETS.arch;
      syncOsDistro();
      return distro;
    },
  };

  const softwareUpdates: SoftwareUpdatePort = {
    state: osState.state,
    subscribe: osState.subscribe,
    checkNow: async () => {
      osState.set((prev) => ({
        ...prev,
        checking: true,
        statusMessage: 'Checking OS packages, kernel, drivers, and fwupd firmware…',
      }));
      await new Promise((r) => setTimeout(r, 420));
      osState.set((prev) => ({
        ...prev,
        checking: false,
        lastCheckedAt: Date.now(),
        statusMessage:
          prev.distro.family === 'nixos'
            ? 'NixOS declarative mode active — run nixos-rebuild when ready.'
            : prev.updates.length === 0
              ? `${prev.distro.prettyName} is up to date.`
              : `${prev.updates.length} system update(s) available.`,
      }));
    },
    installUpdates: async () => {
      if (osState.state().distro.family === 'nixos') {
        osState.set((prev) => ({
          ...prev,
          statusMessage:
            'NixOS is declarative-safe: copy or run `sudo nixos-rebuild switch --upgrade` without mutating flakes.',
        }));
        return;
      }
      osState.set((prev) => ({
        ...prev,
        installing: true,
        progress: 0.2,
        statusMessage: 'Downloading kernel, GPU drivers, and LVFS firmware…',
      }));
      await new Promise((r) => setTimeout(r, 320));
      osState.set((prev) => ({
        ...prev,
        progress: 0.72,
        statusMessage: 'Applying system updates and verifying fwupd capsule…',
      }));
      await new Promise((r) => setTimeout(r, 320));
      osState.set((prev) => ({
        ...prev,
        installing: false,
        progress: 1,
        updates: [],
        requiresRestart: true,
        statusMessage: `${prev.distro.prettyName} updated. Restart to boot the new kernel & firmware.`,
      }));
    },
    setAutomaticChecks: async (enabled) => {
      osState.set((prev) => ({ ...prev, automaticChecks: enabled }));
    },
    setChannel: async (next) => {
      channel = next;
      syncOsDistro();
    },
  };

  return { store, softwareUpdates };
}
