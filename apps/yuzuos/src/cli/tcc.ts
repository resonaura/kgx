/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  resolveTccServiceAlias,
  type TccClientType,
  type TccEntry,
  type TccService,
} from '@kgx/desktop';
import { openTccDatabase, type TccDatabaseOptions } from '../services/privacy/tcc-db.js';
import { createWirePlumberAccessController } from '../services/privacy/wireplumber.js';

export interface TccCliResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

function formatTable(entries: readonly TccEntry[]): string {
  if (entries.length === 0) return 'No TCC entries found.\n';
  const header = ['SERVICE', 'CLIENT', 'TYPE', 'AUTH', 'REASON', 'INDIRECT', 'EXPIRES'].join('\t');
  const lines = entries.map((e) =>
    [
      e.service,
      e.client,
      e.clientType,
      e.authValue,
      e.authReason,
      e.indirectObject || '-',
      e.expiresAt ? new Date(e.expiresAt).toISOString() : '-',
    ].join('\t'),
  );
  return `${header}\n${lines.join('\n')}\n`;
}

function usage(): string {
  return [
    'Usage:',
    '  yuzu-tcc list [service] [--json]',
    '  yuzu-tcc reset <Service|All> [client_id]',
    '  yuzu-tcc grant <Service> <client_id> [--type bundle_id|flatpak_id|executable_path] [--target <app_id>] [--expires <ms>]',
    '  yuzu-tcc revoke <Service> <client_id> [--target <app_id>]',
    '',
  ].join('\n');
}

function parseFlags(argv: readonly string[]): {
  readonly positional: readonly string[];
  readonly flags: Readonly<Record<string, string | boolean>>;
} {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--json') {
      flags.json = true;
    } else if (arg.startsWith('--') && i + 1 < argv.length) {
      flags[arg.slice(2)] = argv[i + 1]!;
      i += 1;
    } else if (!arg.startsWith('--')) {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

/**
 * `tccutil`-compatible CLI entry point operating directly on `~/.local/share/yuzu/tcc/tcc.db`
 * and syncing WirePlumber policy / cutting off streams on revoke or reset.
 */
export async function runTccCli(
  argv: readonly string[],
  options: TccDatabaseOptions & { readonly skipWirePlumber?: boolean } = {},
): Promise<TccCliResult> {
  const { positional, flags } = parseFlags(argv);
  const [command, rawService, clientId] = positional;

  if (!command || command === 'help' || command === '--help' || command === '-h') {
    return { code: 0, stdout: usage(), stderr: '' };
  }

  const db = openTccDatabase(options);
  const wireplumber = options.skipWirePlumber
    ? null
    : createWirePlumberAccessController({ report: () => undefined });

  try {
    if (command === 'list') {
      let filterService: TccService | undefined;
      if (rawService && rawService.toLowerCase() !== 'all') {
        const resolved = resolveTccServiceAlias(rawService);
        if (!resolved) {
          return { code: 2, stdout: '', stderr: `Unknown TCC service: ${rawService}\n` };
        }
        filterService = resolved;
      }
      const entries = db.list(filterService);
      const stdout = flags.json ? `${JSON.stringify(entries, null, 2)}\n` : formatTable(entries);
      return { code: 0, stdout, stderr: '' };
    }

    if (command === 'reset') {
      if (!rawService) {
        return { code: 2, stdout: '', stderr: `Missing service argument.\n${usage()}` };
      }
      const target: TccService | 'all' | null =
        rawService.toLowerCase() === 'all' ? 'all' : resolveTccServiceAlias(rawService);
      if (!target) {
        return { code: 2, stdout: '', stderr: `Unknown TCC service: ${rawService}\n` };
      }
      const removed = db.reset(target, clientId);
      wireplumber?.syncPolicy(db.list());
      if (wireplumber) {
        for (const entry of removed) {
          await wireplumber.revokeActiveStreams(entry.client, entry.service);
        }
      }
      return {
        code: 0,
        stdout: `Successfully reset ${rawService}${clientId ? ` for ${clientId}` : ''} (${removed.length} entries).\n`,
        stderr: '',
      };
    }

    if (command === 'grant' || command === 'revoke') {
      if (!rawService || !clientId) {
        return { code: 2, stdout: '', stderr: `Missing service or client_id.\n${usage()}` };
      }
      const service = resolveTccServiceAlias(rawService);
      if (!service) {
        return { code: 2, stdout: '', stderr: `Unknown TCC service: ${rawService}\n` };
      }
      const rawType = typeof flags.type === 'string' ? flags.type : 'bundle_id';
      const clientType: TccClientType =
        rawType === 'flatpak_id' || rawType === 'executable_path' ? rawType : 'bundle_id';
      const indirectObject = typeof flags.target === 'string' ? flags.target : '';
      const rawExpires = typeof flags.expires === 'string' ? Number(flags.expires) : null;
      const expiresAt = rawExpires !== null && Number.isFinite(rawExpires) ? rawExpires : null;

      db.upsert({
        service,
        client: clientId,
        clientType,
        authValue: command === 'grant' ? 'allowed' : 'denied',
        authReason: 'user_set',
        indirectObject,
        expiresAt,
      });
      wireplumber?.syncPolicy(db.list());
      if (command === 'revoke' && wireplumber) {
        await wireplumber.revokeActiveStreams(clientId, service);
      }
      return {
        code: 0,
        stdout: `${command === 'grant' ? 'Granted' : 'Revoked'} ${service} for ${clientId}.\n`,
        stderr: '',
      };
    }

    return { code: 2, stdout: '', stderr: `Unknown command: ${command}\n${usage()}` };
  } finally {
    db.close();
  }
}

if (import.meta.main) {
  const result = await runTccCli(process.argv.slice(2));
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  process.exit(result.code);
}
