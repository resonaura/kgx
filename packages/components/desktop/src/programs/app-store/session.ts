/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue, type Value } from '../../core/value.js';
import { STORE_APP_NAME } from '../../locale/programs/apps/app-store.js';
import type {
  AppStoreHost,
  CompatPrefixRecord,
  CompatRuntimeInventory,
  CuratedRecipe,
  DistroFamily,
  ExeLaunchResult,
  InstallProgressEvent,
  NixSnippet,
  PackageSource,
  RatingSummary,
  StoreApp,
  StoreDistroInfo,
  StoreReview,
  StoreSection,
  YuzuChannel,
} from './types.js';

export interface AppStoreState {
  readonly loading: boolean;
  readonly section: StoreSection;
  readonly query: string;
  readonly selectedAppId: string | null;
  readonly apps: readonly StoreApp[];
  readonly searchResults: readonly StoreApp[];
  readonly distro: StoreDistroInfo | null;
  readonly channel: YuzuChannel;
  readonly repoUrl: string;
  readonly recipes: readonly CuratedRecipe[];
  readonly inventory: CompatRuntimeInventory | null;
  readonly prefixes: readonly CompatPrefixRecord[];
  readonly progressByApp: Readonly<Record<string, InstallProgressEvent>>;
  readonly reviewsByApp: Readonly<
    Record<string, { readonly reviews: readonly StoreReview[]; readonly summary: RatingSummary }>
  >;
  readonly notice: string | null;
  readonly error: string | null;
  readonly busyExe: boolean;
  readonly lastExeResult: ExeLaunchResult | null;
}

const INITIAL_STATE: AppStoreState = {
  loading: true,
  section: 'discover',
  query: '',
  selectedAppId: null,
  apps: [],
  searchResults: [],
  distro: null,
  channel: 'stable',
  repoUrl: 'https://repo.yuzuos.org',
  recipes: [],
  inventory: null,
  prefixes: [],
  progressByApp: {},
  reviewsByApp: {},
  notice: null,
  error: null,
  busyExe: false,
  lastExeResult: null,
};

export class AppStoreSession {
  readonly state: Value<AppStoreState> = createValue(INITIAL_STATE);
  private readonly cancelled = new Set<string>();

  constructor(readonly host: AppStoreHost) {}

  async start(): Promise<void> {
    this.state.set((s) => ({ ...s, loading: true, error: null }));
    try {
      const [distro, apps, chan, recipes, inventory, prefixes] = await Promise.all([
        this.host.store.distro(),
        this.host.store.listCatalog(),
        this.host.store.getChannel(),
        this.host.compat.recipes(),
        this.host.compat.inventory(),
        this.host.compat.prefixes(),
      ]);
      this.state.set((s) => ({
        ...s,
        loading: false,
        distro,
        apps,
        channel: chan.channel,
        repoUrl: chan.repoUrl,
        recipes,
        inventory,
        prefixes,
      }));
    } catch (err) {
      this.state.set((s) => ({
        ...s,
        loading: false,
        error: err instanceof Error ? err.message : String(err),
      }));
    }
  }

  async refresh(): Promise<void> {
    await this.start();
  }

  setSection(section: StoreSection): void {
    this.state.set((s) => ({ ...s, section, selectedAppId: null, error: null }));
  }

  async setQuery(query: string): Promise<void> {
    this.state.set((s) => ({ ...s, query, selectedAppId: null }));
    if (!query.trim()) {
      this.state.set((s) => ({ ...s, searchResults: [] }));
      return;
    }
    try {
      const searchResults = await this.host.store.search(query);
      this.state.set((s) => (s.query === query ? { ...s, searchResults } : s));
    } catch (err) {
      this.state.set((s) => ({
        ...s,
        error: err instanceof Error ? err.message : String(err),
      }));
    }
  }

  async openDetail(appId: string): Promise<void> {
    this.state.set((s) => ({ ...s, selectedAppId: appId, error: null }));
    try {
      const [details, rev] = await Promise.all([
        this.host.store.getDetails(appId),
        this.host.store.getReviews(appId),
      ]);
      this.state.set((s) => ({
        ...s,
        apps: details
          ? s.apps.some((a) => a.id === details.id)
            ? s.apps.map((a) => (a.id === details.id ? details : a))
            : [...s.apps, details]
          : s.apps,
        reviewsByApp: { ...s.reviewsByApp, [appId]: rev },
      }));
    } catch (err) {
      this.state.set((s) => ({
        ...s,
        error: err instanceof Error ? err.message : String(err),
      }));
    }
  }

  closeDetail(): void {
    this.state.set((s) => ({ ...s, selectedAppId: null }));
  }

  /** Zero-trust App Management consent gate: App Store itself asks on first run! */
  private async ensureAppManagementConsent(action: string): Promise<boolean> {
    const privacy = this.host.privacy;
    if (!privacy) return true;
    const outcome = await privacy.request({
      service: 'app-management',
      client: 'app-store',
      clientType: 'bundle_id',
      appName: STORE_APP_NAME,
      usageDescription: `${STORE_APP_NAME} needs App Management permission to ${action} inside Applications.`,
    });
    if (outcome.authValue !== 'allowed' && outcome.authValue !== 'limited') {
      this.state.set((s) => ({
        ...s,
        error: `App Management permission denied for ${STORE_APP_NAME}. Enable it in Settings → Privacy & Security → App Management.`,
      }));
      return false;
    }
    return true;
  }

  cancelInstall(appId: string): void {
    this.cancelled.add(appId);
    this.state.set((s) => {
      const next = { ...s.progressByApp };
      delete next[appId];
      return { ...s, progressByApp: next, notice: 'Cancelled operation.' };
    });
  }

  async installApp(appId: string, source: PackageSource = 'auto'): Promise<void> {
    if (!(await this.ensureAppManagementConsent(`install “${appId}”`))) return;
    this.cancelled.delete(appId);
    this.state.set((s) => ({
      ...s,
      error: null,
      progressByApp: {
        ...s.progressByApp,
        [appId]: {
          appId,
          source,
          phase: 'starting',
          progress: 0.05,
          message: 'Starting installation…',
          done: false,
        },
      },
    }));
    try {
      await this.host.store.install(appId, source, (ev) => {
        if (this.cancelled.has(appId)) return;
        this.state.set((s) => ({
          ...s,
          progressByApp: { ...s.progressByApp, [appId]: ev },
        }));
      });
      if (this.cancelled.has(appId)) return;
      const apps = await this.host.store.listCatalog();
      this.state.set((s) => {
        const next = { ...s.progressByApp };
        delete next[appId];
        return {
          ...s,
          apps,
          progressByApp: next,
          notice: `Installed and projected into ~/Applications.`,
        };
      });
    } catch (err) {
      this.state.set((s) => {
        const next = { ...s.progressByApp };
        delete next[appId];
        return {
          ...s,
          progressByApp: next,
          error: err instanceof Error ? err.message : String(err),
        };
      });
    }
  }

  async updateApp(appId: string, source: PackageSource = 'auto'): Promise<void> {
    if (!(await this.ensureAppManagementConsent(`update “${appId}”`))) return;
    this.state.set((s) => ({
      ...s,
      error: null,
      progressByApp: {
        ...s.progressByApp,
        [appId]: {
          appId,
          source,
          phase: 'updating',
          progress: 0.08,
          message: 'Checking update…',
          done: false,
        },
      },
    }));
    try {
      await this.host.store.update(appId, source, (ev) => {
        this.state.set((s) => ({
          ...s,
          progressByApp: { ...s.progressByApp, [appId]: ev },
        }));
      });
      const apps = await this.host.store.listCatalog();
      this.state.set((s) => {
        const next = { ...s.progressByApp };
        delete next[appId];
        return { ...s, apps, progressByApp: next, notice: 'Application updated.' };
      });
    } catch (err) {
      this.state.set((s) => {
        const next = { ...s.progressByApp };
        delete next[appId];
        return {
          ...s,
          progressByApp: next,
          error: err instanceof Error ? err.message : String(err),
        };
      });
    }
  }

  async updateAll(): Promise<void> {
    const pending = this.state.state().apps.filter((a) => a.installed && a.updateAvailable);
    for (const app of pending) {
      await this.updateApp(app.id, app.source);
    }
  }

  async removeApp(appId: string, source: PackageSource): Promise<void> {
    if (!(await this.ensureAppManagementConsent(`remove “${appId}”`))) return;
    try {
      await this.host.store.remove(appId, source);
      const apps = await this.host.store.listCatalog();
      this.state.set((s) => ({ ...s, apps, notice: 'Removed from ~/Applications.' }));
    } catch (err) {
      this.state.set((s) => ({
        ...s,
        error: err instanceof Error ? err.message : String(err),
      }));
    }
  }

  async openApp(appId: string): Promise<void> {
    try {
      await this.host.store.openApp(appId);
    } catch (err) {
      this.state.set((s) => ({
        ...s,
        error: err instanceof Error ? err.message : String(err),
      }));
    }
  }

  async submitReview(input: {
    readonly appId: string;
    readonly author: string;
    readonly rating: number;
    readonly summary: string;
    readonly description: string;
    readonly version: string;
  }): Promise<void> {
    await this.host.store.submitReview(input);
    const rev = await this.host.store.getReviews(input.appId);
    this.state.set((s) => ({
      ...s,
      reviewsByApp: { ...s.reviewsByApp, [input.appId]: rev },
      notice: 'Review published to YuzuOS Community.',
    }));
  }

  async setChannel(channel: YuzuChannel): Promise<void> {
    const next = await this.host.store.setChannel(channel);
    this.state.set((s) => ({
      ...s,
      channel: next.channel,
      repoUrl: next.repoUrl,
      notice: `Switched YuzuOS App Channel to ${next.channel}.`,
    }));
  }

  async setSimulatedDistro(family: DistroFamily): Promise<void> {
    if (!this.host.store.setSimulatedDistro) return;
    const distro = await this.host.store.setSimulatedDistro(family);
    this.state.set((s) => ({ ...s, distro }));
  }

  async getNixSnippet(app: StoreApp): Promise<NixSnippet> {
    return this.host.store.getNixSnippet(app.id, app.flatpakId, app.nixAttr);
  }

  async launchWindowsInstaller(options: {
    readonly path?: string;
    readonly recipeId?: string;
    readonly modeId?: string;
  }): Promise<ExeLaunchResult | null> {
    let target = options.path;
    if (!target && this.host.compat.pickLocalInstaller) {
      target = (await this.host.compat.pickLocalInstaller()) ?? undefined;
    }
    if (!target) return null;
    this.state.set((s) => ({ ...s, busyExe: true, error: null }));
    try {
      const result = await this.host.compat.launchExe({
        path: target,
        ...(options.recipeId ? { recipeId: options.recipeId } : {}),
        ...(options.modeId ? { modeId: options.modeId } : {}),
      });
      const prefixes = await this.host.compat.prefixes();
      this.state.set((s) => ({
        ...s,
        busyExe: false,
        prefixes,
        lastExeResult: result,
        notice: result.message,
      }));
      return result;
    } catch (err) {
      this.state.set((s) => ({
        ...s,
        busyExe: false,
        error: err instanceof Error ? err.message : String(err),
      }));
      return null;
    }
  }
}
