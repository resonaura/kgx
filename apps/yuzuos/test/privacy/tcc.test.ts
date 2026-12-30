/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildBwrapCommand } from '../../src/apps/sandbox.js';
import { runTccCli } from '../../src/cli/tcc.js';
import {
  createWirePlumberAccessController,
  openTccDatabase,
  permissionStoreToTccService,
  renderWirePlumberTccPolicy,
  tccServiceToPermissionStore,
  type PipeWireRunner,
} from '../../src/services/privacy/index.js';

let workDir: string;

beforeEach(async () => {
  workDir = await mkdtemp(join(tmpdir(), 'yuzu-tcc-test-'));
});

afterEach(() => rm(workDir, { recursive: true, force: true }));

describe('TccDatabase (SQLite + system override layering)', () => {
  it('stores, checks, expires, resets, and layers /etc/yuzu/tcc/tcc.db overrides', () => {
    const sysPath = join(workDir, 'system.db');
    const userPath = join(workDir, 'user.db');

    const sysDb = openTccDatabase({ userDbPath: sysPath, systemDbPath: '' });
    sysDb.upsert({
      service: 'camera',
      client: 'com.corp.locked',
      clientType: 'bundle_id',
      authValue: 'denied',
      authReason: 'system_set',
    });
    sysDb.upsert({
      service: 'microphone',
      client: 'com.corp.default',
      clientType: 'bundle_id',
      authValue: 'allowed',
      authReason: 'user_set',
    });
    sysDb.close();

    const db = openTccDatabase({ userDbPath: userPath, systemDbPath: sysPath });
    try {
      // User tries to override a system_set policy — system_set must still win.
      db.upsert({
        service: 'camera',
        client: 'com.corp.locked',
        authValue: 'allowed',
        authReason: 'user_set',
      });
      expect(db.check('camera', 'com.corp.locked')).toBe('denied');

      // User can override non-system_set default from system DB.
      db.upsert({
        service: 'microphone',
        client: 'com.corp.default',
        authValue: 'denied',
        authReason: 'user_set',
      });
      expect(db.check('microphone', 'com.corp.default')).toBe('denied');

      // Sequoia periodic Screen Recording expiry returns `unknown` once expired.
      db.upsert({
        service: 'screen-recording',
        client: 'com.obsproject.Studio',
        clientType: 'flatpak_id',
        authValue: 'allowed',
        authReason: 'user_consent',
        expiresAt: 1000,
      });
      expect(db.check('screen-recording', 'com.obsproject.Studio', '', 500)).toBe('allowed');
      expect(db.check('screen-recording', 'com.obsproject.Studio', '', 2000)).toBe('unknown');

      // External display indicator pref persists in SQLite.
      expect(db.getBooleanPref('indicators_on_external_displays', true)).toBe(true);
      db.setBooleanPref('indicators_on_external_displays', false);
      expect(db.getBooleanPref('indicators_on_external_displays', true)).toBe(false);
    } finally {
      db.close();
    }
  });
});

describe('yuzu-tcc CLI', () => {
  it('supports grant, list --json, revoke, and reset subcommands', async () => {
    const dbPath = join(workDir, 'cli.db');
    const opts = { userDbPath: dbPath, systemDbPath: '', skipWirePlumber: true };

    const grant = await runTccCli(
      ['grant', 'Camera', 'com.resonaura.meet', '--type', 'bundle_id'],
      opts,
    );
    expect(grant.code).toBe(0);

    const list = await runTccCli(['list', 'camera', '--json'], opts);
    expect(list.code).toBe(0);
    const parsed = JSON.parse(list.stdout) as { client: string; authValue: string }[];
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({ client: 'com.resonaura.meet', authValue: 'allowed' });

    const revoke = await runTccCli(['revoke', 'Camera', 'com.resonaura.meet'], opts);
    expect(revoke.code).toBe(0);

    const listAfter = await runTccCli(['list', 'camera', '--json'], opts);
    const parsedAfter = JSON.parse(listAfter.stdout) as { authValue: string }[];
    expect(parsedAfter[0]?.authValue).toBe('denied');

    const reset = await runTccCli(['reset', 'All'], opts);
    expect(reset.code).toBe(0);
    const empty = await runTccCli(['list', '--json'], opts);
    expect(JSON.parse(empty.stdout)).toEqual([]);
  });
});

describe('WirePlumber access control & immediate stream cutoff', () => {
  it('writes policy and destroys matching PipeWire nodes on revocation', async () => {
    const policyPath = join(workDir, '60-yuzu-tcc.conf');
    const destroyed: string[] = [];
    const runner: PipeWireRunner = async (cmd, args) => {
      if (cmd === 'pw-dump') {
        return JSON.stringify([
          {
            id: 42,
            type: 'PipeWire:Interface:Node',
            info: {
              props: {
                'pipewire.access.portal.app_id': 'com.resonaura.meet',
                'media.class': 'Stream/Input/Video',
              },
            },
          },
          {
            id: 99,
            type: 'PipeWire:Interface:Node',
            info: {
              props: {
                'application.id': 'com.other.app',
                'media.class': 'Stream/Input/Video',
              },
            },
          },
        ]);
      }
      destroyed.push(args.join(' '));
      return '';
    };

    const wp = createWirePlumberAccessController({ policyPath, runner });
    wp.syncPolicy([
      {
        service: 'camera',
        client: 'com.resonaura.meet',
        clientType: 'bundle_id',
        authValue: 'allowed',
        authReason: 'user_consent',
        indirectObject: '',
        lastModifiedAt: Date.now(),
        expiresAt: null,
      },
    ]);

    const content = await readFile(policyPath, 'utf8');
    expect(content).toContain('com.resonaura.meet');
    expect(content).toContain('Video/Source');
    expect(renderWirePlumberTccPolicy([])).toContain('yuzu.tcc.enforce = true');

    const cut = await wp.revokeActiveStreams('com.resonaura.meet', 'camera');
    expect(cut).toEqual([42]);
    expect(destroyed).toEqual(['destroy 42']);
  });
});

describe('xdg-desktop-portal PermissionStore mapping & bwrap sandbox', () => {
  it('maps PermissionStore tables bidirectionally to TCC services', () => {
    expect(permissionStoreToTccService('devices', 'camera')).toBe('camera');
    expect(permissionStoreToTccService('screencast', 'screencast')).toBe('screen-recording');
    expect(tccServiceToPermissionStore('microphone')).toEqual(['devices', 'microphone']);
    expect(tccServiceToPermissionStore('location')).toEqual(['location', 'location']);
  });

  it('builds bwrap command hiding /dev/video0 and TCC DB while binding only granted folders', () => {
    const argv = buildBwrapCommand({
      appId: 'com.example.demo',
      command: ['/opt/demo/bin/demo'],
      home: '/home/alice',
      runtimeDir: '/run/user/1000',
      bundleDir: '/home/alice/Applications/Demo.app',
      roBinds: ['/home/alice/.local/share/fonts'],
      policy: {
        check: (svc) => (svc === 'files:desktop' ? 'allowed' : 'denied'),
      },
      exists: () => true,
    });
    expect(argv[0]).toBe('bwrap');
    expect(argv).not.toContain('/dev/video0');
    expect(argv).toContain('/home/alice/Desktop');
    expect(argv).not.toContain('/home/alice/Documents');
    // Bundle and runtime/font overlays inside `$HOME` must be mounted AFTER `--tmpfs /home/alice`.
    const tmpfsHomeIdx = argv.indexOf('/home/alice');
    const bundleIdx = argv.indexOf('/home/alice/Applications/Demo.app');
    const fontsIdx = argv.indexOf('/home/alice/.local/share/fonts');
    expect(tmpfsHomeIdx).toBeGreaterThan(-1);
    expect(bundleIdx).toBeGreaterThan(tmpfsHomeIdx);
    expect(fontsIdx).toBeGreaterThan(tmpfsHomeIdx);

    // Full Disk Access still masks ~/.local/share/yuzu/tcc so apps cannot tamper with TCC DB.
    const fdaArgv = buildBwrapCommand({
      appId: 'com.example.fda',
      command: ['/opt/fda/bin/fda'],
      home: '/home/alice',
      runtimeDir: '/run/user/1000',
      policy: {
        check: (svc) => (svc === 'full-disk-access' || svc === 'camera' ? 'allowed' : 'denied'),
      },
      exists: () => true,
    });
    expect(fdaArgv).toContain('/dev/video0');
    expect(fdaArgv).toContain('/home/alice/.local/share/yuzu/tcc');
  });
});
