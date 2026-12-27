/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readdir, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { Watch } from './watch.js';

/**
 * Third-party & bundled `.app` widget manifest discovery for YuzuOS Linux hosts.
 * Scans:
 * - Built-in & `/Applications/*.app/Contents/Widgets/widgets.json`
 * - `~/.local/share/yuzu/widgets/<pack>/widgets.json`
 * Validates containment so symlinks never escape their bundle/pack root, and watches for
 * hot-install / hot-uninstall updates.
 */

export type DiscoveredWidgetConfigField =
  | {
      readonly key: string;
      readonly label: string;
      readonly description?: string;
      readonly type: 'string';
      readonly defaultValue: string;
      readonly placeholder?: string;
      readonly maxLength?: number;
    }
  | {
      readonly key: string;
      readonly label: string;
      readonly description?: string;
      readonly type: 'boolean';
      readonly defaultValue: boolean;
    }
  | {
      readonly key: string;
      readonly label: string;
      readonly description?: string;
      readonly type: 'number';
      readonly defaultValue: number;
      readonly min?: number;
      readonly max?: number;
      readonly step?: number;
    }
  | {
      readonly key: string;
      readonly label: string;
      readonly description?: string;
      readonly type: 'select';
      readonly defaultValue: string;
      readonly options: readonly { readonly value: string; readonly label: string }[];
    }
  | {
      readonly key: string;
      readonly label: string;
      readonly description?: string;
      readonly type: 'dynamicOptions';
      readonly defaultValue: string;
      readonly queryKey: string;
      readonly emptyLabel?: string;
    };

export interface DiscoveredWidgetManifest {
  readonly id: string;
  readonly appId: string;
  readonly appName: string;
  readonly displayName: string;
  readonly description: string;
  readonly supportedFamilies: readonly ('small' | 'medium' | 'large' | 'extraLarge')[];
  readonly entryPath?: string;
  readonly manifestPath: string;
  readonly bundlePath: string;
  readonly prefersFullColor?: boolean;
  readonly edgeToEdge?: boolean;
  readonly refreshPolicy: {
    readonly intervalSeconds: number;
    readonly pushEnabled?: boolean;
    readonly throttleWhenHidden?: boolean;
  };
  readonly intents?: readonly {
    readonly id: string;
    readonly title: string;
    readonly description?: string;
  }[];
  readonly configurationSchema?: {
    readonly fields: readonly DiscoveredWidgetConfigField[];
  };
}

export interface DiscoveredWidgetsResult {
  readonly widgets: readonly DiscoveredWidgetManifest[];
  readonly broken: readonly { readonly path: string; readonly reason: string }[];
}

const VALID_FAMILIES = new Set(['small', 'medium', 'large', 'extraLarge']);

async function safeChild(root: string, file: string): Promise<string | null> {
  try {
    const resolved = await realpath(join(root, file));
    const rel = relative(root, resolved);
    if (rel.startsWith('..') || isAbsolute(rel)) return null;
    return resolved;
  } catch {
    return null;
  }
}

async function readWidgetManifestFile(
  rootPath: string,
  manifestPath: string,
): Promise<readonly DiscoveredWidgetManifest[]> {
  const text = await readFile(manifestPath, 'utf8');
  const parsed: unknown = JSON.parse(text);
  const rawList = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' &&
        parsed !== null &&
        'widgets' in parsed &&
        Array.isArray((parsed as { widgets: unknown }).widgets)
      ? (parsed as { widgets: unknown[] }).widgets
      : [];

  const out: DiscoveredWidgetManifest[] = [];
  for (const item of rawList) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
    const rec = item as Readonly<Record<string, unknown>>;
    if (
      typeof rec.id !== 'string' ||
      rec.id.trim() === '' ||
      typeof rec.appId !== 'string' ||
      rec.appId.trim() === '' ||
      typeof rec.displayName !== 'string' ||
      rec.displayName.trim() === ''
    ) {
      continue;
    }
    const families = Array.isArray(rec.supportedFamilies)
      ? rec.supportedFamilies.filter(
          (f): f is 'small' | 'medium' | 'large' | 'extraLarge' =>
            typeof f === 'string' && VALID_FAMILIES.has(f),
        )
      : [];
    if (families.length === 0) continue;

    let entryPath: string | undefined;
    if (typeof rec.entry === 'string' && rec.entry.trim() !== '') {
      const safe = await safeChild(rootPath, rec.entry.trim());
      if (!safe) continue; // Reject symlink/traversal escapes cleanly.
      entryPath = safe;
    }

    const rp =
      typeof rec.refreshPolicy === 'object' && rec.refreshPolicy !== null
        ? (rec.refreshPolicy as Readonly<Record<string, unknown>>)
        : {};
    const intervalSeconds =
      typeof rp.intervalSeconds === 'number' &&
      Number.isFinite(rp.intervalSeconds) &&
      rp.intervalSeconds >= 0
        ? rp.intervalSeconds
        : 900;

    const schemaRaw =
      typeof rec.configurationSchema === 'object' && rec.configurationSchema !== null
        ? (rec.configurationSchema as Readonly<Record<string, unknown>>)
        : null;
    const fields: DiscoveredWidgetConfigField[] =
      schemaRaw && Array.isArray(schemaRaw.fields)
        ? schemaRaw.fields.flatMap((entry): readonly DiscoveredWidgetConfigField[] => {
            if (typeof entry !== 'object' || entry === null) return [];
            const f = entry as Readonly<Record<string, unknown>>;
            if (typeof f.key !== 'string' || typeof f.label !== 'string') return [];
            const base = {
              key: f.key,
              label: f.label,
              ...(typeof f.description === 'string' ? { description: f.description } : {}),
            };
            if (f.type === 'string') {
              return [
                {
                  ...base,
                  type: 'string',
                  defaultValue: typeof f.defaultValue === 'string' ? f.defaultValue : '',
                  ...(typeof f.placeholder === 'string' ? { placeholder: f.placeholder } : {}),
                  ...(typeof f.maxLength === 'number' ? { maxLength: f.maxLength } : {}),
                },
              ];
            }
            if (f.type === 'boolean') {
              return [
                {
                  ...base,
                  type: 'boolean',
                  defaultValue: typeof f.defaultValue === 'boolean' ? f.defaultValue : false,
                },
              ];
            }
            if (f.type === 'number') {
              return [
                {
                  ...base,
                  type: 'number',
                  defaultValue: typeof f.defaultValue === 'number' ? f.defaultValue : 0,
                  ...(typeof f.min === 'number' ? { min: f.min } : {}),
                  ...(typeof f.max === 'number' ? { max: f.max } : {}),
                  ...(typeof f.step === 'number' ? { step: f.step } : {}),
                },
              ];
            }
            if (f.type === 'select') {
              const options = Array.isArray(f.options)
                ? f.options.flatMap((opt) => {
                    if (typeof opt !== 'object' || opt === null) return [];
                    const o = opt as Readonly<Record<string, unknown>>;
                    return typeof o.value === 'string' && typeof o.label === 'string'
                      ? [{ value: o.value, label: o.label }]
                      : [];
                  })
                : [];
              return [
                {
                  ...base,
                  type: 'select',
                  defaultValue:
                    typeof f.defaultValue === 'string' ? f.defaultValue : (options[0]?.value ?? ''),
                  options,
                },
              ];
            }
            if (
              f.type === 'dynamicOptions' &&
              typeof f.queryKey === 'string' &&
              f.queryKey.trim() !== ''
            ) {
              return [
                {
                  ...base,
                  type: 'dynamicOptions',
                  defaultValue: typeof f.defaultValue === 'string' ? f.defaultValue : '',
                  queryKey: f.queryKey.trim(),
                  ...(typeof f.emptyLabel === 'string' ? { emptyLabel: f.emptyLabel } : {}),
                },
              ];
            }
            return [];
          })
        : [];
    const intents = Array.isArray(rec.intents)
      ? rec.intents.flatMap((entry) => {
          if (typeof entry !== 'object' || entry === null) return [];
          const e = entry as Readonly<Record<string, unknown>>;
          return typeof e.id === 'string' && typeof e.title === 'string'
            ? [
                {
                  id: e.id,
                  title: e.title,
                  ...(typeof e.description === 'string' ? { description: e.description } : {}),
                },
              ]
            : [];
        })
      : [];

    out.push({
      id: rec.id.trim(),
      appId: rec.appId.trim(),
      appName:
        typeof rec.appName === 'string' && rec.appName.trim()
          ? rec.appName.trim()
          : rec.appId.trim(),
      displayName: rec.displayName.trim(),
      description: typeof rec.description === 'string' ? rec.description.trim() : '',
      supportedFamilies: families,
      ...(entryPath ? { entryPath } : {}),
      manifestPath,
      bundlePath: rootPath,
      ...(rec.prefersFullColor === true ? { prefersFullColor: true } : {}),
      ...(rec.edgeToEdge === true ? { edgeToEdge: true } : {}),
      refreshPolicy: {
        intervalSeconds,
        ...(typeof rp.pushEnabled === 'boolean' ? { pushEnabled: rp.pushEnabled } : {}),
        ...(typeof rp.throttleWhenHidden === 'boolean'
          ? { throttleWhenHidden: rp.throttleWhenHidden }
          : {}),
      },
      ...(intents.length > 0 ? { intents } : {}),
      ...(fields.length > 0 ? { configurationSchema: { fields } } : {}),
    });
  }
  return out;
}

async function listDirSafe(folder: string): Promise<readonly string[]> {
  try {
    return (await readdir(folder)).toSorted();
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : undefined;
    if (code === 'ENOENT' || code === 'ENOTDIR') return [];
    throw error;
  }
}

/**
 * Discovers all valid `widgets.json` manifests inside:
 * - `<appFolder>/<name>.app/Contents/Widgets/widgets.json`
 * - `<standaloneWidgetFolder>/<pack>/widgets.json` (and direct `<standaloneWidgetFolder>/widgets.json`)
 */
export async function discoverWidgetBundles(options: {
  readonly appFolders?: readonly string[];
  readonly widgetFolders?: readonly string[];
}): Promise<DiscoveredWidgetsResult> {
  const widgets: DiscoveredWidgetManifest[] = [];
  const broken: { path: string; reason: string }[] = [];
  const seenIds = new Set<string>();

  const ingest = async (rootDir: string, manifestRel: string): Promise<void> => {
    const resolvedRoot = await realpath(resolve(rootDir)).catch(() => null);
    if (!resolvedRoot) return;
    const manifestPath = await safeChild(resolvedRoot, manifestRel);
    if (!manifestPath) return;
    try {
      const found = await readWidgetManifestFile(resolvedRoot, manifestPath);
      for (const w of found) {
        if (seenIds.has(w.id)) continue;
        seenIds.add(w.id);
        widgets.push(w);
      }
    } catch (error) {
      broken.push({
        path: manifestPath,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  };

  for (const appDir of options.appFolders ?? []) {
    const names = await listDirSafe(appDir);
    for (const name of names) {
      if (!name.endsWith('.app')) continue;
      await ingest(join(appDir, name), 'Contents/Widgets/widgets.json');
    }
  }

  for (const widgetDir of options.widgetFolders ?? []) {
    await ingest(widgetDir, 'widgets.json');
    const names = await listDirSafe(widgetDir);
    for (const name of names) {
      if (name.startsWith('.')) continue;
      await ingest(join(widgetDir, name), 'widgets.json');
    }
  }

  return { widgets, broken };
}

/** Watches app & standalone widget folders for hot-install / hot-uninstall events. */
export function watchWidgetFolders(
  folders: readonly string[],
  onChange: () => void,
  report: (message: string) => void = () => undefined,
): () => void {
  const watcher = new Watch(() => {
    watcher.set(folders);
    onChange();
  }, report);
  watcher.set(folders);
  return () => watcher.close();
}
