/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import {
  NativeAppleLocatorProvider,
  type NativeAppleAuthRpc,
} from '../../src/programs/locator/index.js';
import type { LocatorProvider } from '../../src/programs/locator/types.js';
import { applyExternalBatch } from '../../src/programs/notes/library/sync-helpers.js';
import { EMPTY } from '../../src/programs/notes/library/types.js';
import { PhotosSession } from '../../src/programs/photos/session.js';
import { exportOriginals, photoMenu, sharePhotos } from '../../src/programs/photos/view/actions.js';
import {
  AppleAccount,
  AppleDevices,
  appleDeviceImageUrl,
  createICloudDriveFolder,
  decodeAppleNoteProtobuf,
  downloadICloudDriveFile,
  encodeAppleNoteProtobuf,
  listICloudDriveFolder,
  parseICloudPhotoRecords,
  setApplePhotoHidden,
} from '../../src/programs/sync/index.js';

describe('iCloud Photos Hidden sync, sharing lock, Find My hybrid fallback, and iCloud Drive', () => {
  it('falls back to web AppleDevices when native yuzu-apple-authd is signed out', async () => {
    const rpc: NativeAppleAuthRpc = {
      available: () => true,
      async call<T>(method: string): Promise<T> {
        if (method === 'auth.diagnostics') {
          return {
            adi_provisioned: false,
            libs_installed: false,
            device_id_prefix: '1234ABCD',
            client_info: '<MacBookPro13,2>',
            account_state: 'signed_out',
            apple_id: '',
            idms_token_status: 'none',
            silent_refresh_count: 0,
            last_renewed_at: null,
            fmip_host: null,
            fmf_host: null,
            cached_scopes: [],
            offline_key_count: 0,
            backoff_until: null,
            last_error: null,
            clock_ok: true,
          } as T;
        }
        throw new Error(`unexpected rpc ${method}`);
      },
    };
    const playSoundFallback = vi.fn(async () => 'pending' as const);
    const fallback: LocatorProvider = {
      id: 'apple-bridge',
      name: 'Apple Account',
      async snapshot() {
        return {
          people: [],
          devices: [
            {
              kind: 'device',
              id: 'apple:mac-1',
              provider: 'apple-bridge',
              group: 'mine',
              name: 'MacBook Pro',
              model: 'MacBookPro18,1',
              form: 'laptop',
              online: true,
              updatedAt: Date.now(),
              sound: 'idle',
              lost: { active: false },
              notifyFound: false,
              notifyLeftBehind: false,
              canErase: false,
              canLock: true,
            },
          ],
          items: [],
          health: {
            id: 'apple-bridge',
            name: 'Apple Account',
            installed: true,
            connected: true,
            detail: '',
          },
        };
      },
      playSound: playSoundFallback,
    };

    const provider = new NativeAppleLocatorProvider(rpc, fallback);
    const snap = await provider.snapshot();
    expect(snap.health.connected).toBe(true);
    expect(snap.devices).toHaveLength(1);
    expect(snap.health.diagnostics?.deviceIdPrefix).toBe('1234ABCD');
    expect(await provider.playSound('apple:mac-1')).toBe('pending');
    expect(playSoundFallback).toHaveBeenCalledWith('apple:mac-1');
  });

  it('parses Hidden iCloud photos with changeTag and pushes isHidden updates via CloudKit modify', async () => {
    const parsed = parseICloudPhotoRecords(
      [
        {
          recordName: 'master-1',
          recordType: 'CPLMaster',
          fields: {
            filenameEnc: { value: btoa('SECRET.JPG') },
            resOriginalWidth: { value: 1200 },
            resOriginalHeight: { value: 800 },
          },
        },
        {
          recordName: 'asset-1',
          recordType: 'CPLAsset',
          recordChangeTag: 'tag42',
          fields: {
            masterRef: { value: { recordName: 'master-1' } },
            isHidden: { value: 1 },
            assetDate: { value: 1_700_000_000_000 },
          },
        },
      ],
      (u) => u,
    );
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.hidden).toBe(true);
    expect(parsed[0]?.changeTag).toBe('tag42');

    const ask = vi.fn(async () => ({
      records: [{ recordName: 'asset-1', recordChangeTag: 'tag43' }],
    }));
    const tags = await setApplePhotoHidden(
      { ask },
      [{ sourceId: 'asset-1', changeTag: 'tag42' }],
      true,
    );
    expect(tags.get('asset-1')).toBe('tag43');
    expect(ask).toHaveBeenCalledWith(
      'ckdatabasews',
      '/database/1/com.apple.photos.cloud/production/private/records/modify',
      expect.objectContaining({
        operations: [
          expect.objectContaining({
            operationType: 'update',
            record: expect.objectContaining({
              recordName: 'asset-1',
              recordChangeTag: 'tag42',
              fields: { isHidden: { value: 1 } },
            }),
          }),
        ],
      }),
    );
  });

  it('blocks sharing and exporting for Hidden photos in both menu and runtime helpers', async () => {
    const exportLocal = vi.fn(async () => undefined);
    const session = new PhotosSession({
      media: {
        list: async () => [],
        read: async () => new Uint8Array([1, 2, 3]),
        exportLocal,
      },
    });
    session.injectProviderRecords('icloud', [
      {
        id: 'icloud:h1',
        source: 'icloud',
        sourceId: 'h1',
        filename: 'PRIVATE.JPG',
        mediaType: 'image',
        takenAt: Date.now(),
        favorite: false,
        hidden: true,
      },
    ]);
    session.go('hidden');
    session.set({ unlocked: true });
    const hiddenPhotos = session.shown();
    expect(hiddenPhotos).toHaveLength(1);

    await sharePhotos(session, hiddenPhotos);
    await exportOriginals(session, hiddenPhotos);
    expect(exportLocal).not.toHaveBeenCalled();

    const menu = photoMenu(session, hiddenPhotos, ((k: string) => k) as never);
    const labels = menu
      .filter((m): m is Exclude<typeof m, 'separator'> => m !== 'separator')
      .flatMap((m) => ('label' in m ? [m.label] : []));
    expect(labels).not.toContain('Export Unmodified Original');
    expect(labels).not.toContain('Duplicate');
    expect(labels).not.toContain('Slideshow');
    expect(labels).not.toContain('Add to Album');
    expect(labels).toContain('Unhide');
    session.end();
  });

  it('lists, downloads, and creates folders in iCloud Drive via drivews and docws', async () => {
    const ask = vi.fn(async (service: string, path: string) => {
      if (service === 'drivews' && path === '/retrieveItemDetailsInFolders') {
        return [
          {
            name: 'root',
            items: [
              {
                drivewsid: 'FILE::com.apple.CloudDocs::doc-1',
                docwsid: 'doc-1',
                zone: 'com.apple.CloudDocs',
                name: 'Report',
                extension: 'pdf',
                type: 'FILE',
                size: 4096,
                dateModified: '2026-12-30T10:00:00Z',
                etag: 'e1',
              },
            ],
          },
        ];
      }
      if (service === 'docws')
        return { data_token: { url: 'https://cvws.icloud-content.com/file' } };
      if (service === 'drivews' && path === '/createFolders') {
        return {
          folders: [
            {
              drivewsid: 'FOLDER::com.apple.CloudDocs::dir-2',
              zone: 'com.apple.CloudDocs',
              name: 'Taxes',
              type: 'FOLDER',
            },
          ],
        };
      }
      return {};
    });
    const load = vi.fn(async () => new Uint8Array([0x25, 0x50, 0x44, 0x46]));
    const account: Pick<AppleAccount, 'ask' | 'load'> = { ask, load };

    const listed = await listICloudDriveFolder(account);
    expect(listed.items).toHaveLength(1);
    expect(listed.items[0]?.name).toBe('Report.pdf');

    const bytes = await downloadICloudDriveFile(account, 'com.apple.CloudDocs', 'doc-1');
    expect(bytes).toEqual(new Uint8Array([0x25, 0x50, 0x44, 0x46]));

    const created = await createICloudDriveFolder(
      account,
      'FOLDER::com.apple.CloudDocs::root',
      'Taxes',
    );
    expect(created?.type).toBe('FOLDER');
    expect(created?.name).toBe('Taxes');
  });

  it('derives Find My family people with Contacts avatars and Apple CDN device icons', async () => {
    expect(appleDeviceImageUrl('MacBookPro', 'MacBookPro17,1', 'spacegray')).toBe(
      'https://statici.icloud.com/fmipmobile/deviceImages-9.0/MacBookPro/MacBookPro17%2C1-spacegray/online-infobox__2x.png',
    );
    expect(appleDeviceImageUrl('UnknownClass', 'X1,1')).toBeUndefined();

    const fakeAccount = {
      state: { state: () => ({ step: 'in', address: 'owner@icloud.com', name: 'Owner' }) },
      has: (svc: string) => svc === 'findme' || svc === 'contacts',
      ask: async (svc: string) => {
        if (svc === 'findme') {
          return {
            userInfo: {
              prsId: 'self-1',
              membersInfo: {
                'fam-2': { firstName: 'Nadia', lastName: 'Mercer', appleId: 'nadia@example.com' },
              },
            },
            content: [
              {
                id: 'dev-1',
                name: 'Nadia iPhone',
                deviceClass: 'iPhone',
                rawDeviceModel: 'iPhone15,2',
                deviceColor: 'black',
                deviceDisplayName: 'iPhone 14 Pro',
                deviceStatus: '200',
                fmlyShare: true,
                prsId: 'fam-2',
                location: {
                  latitude: 49.28,
                  longitude: -123.12,
                  horizontalAccuracy: 15,
                  timeStamp: 1_700_000_000_000,
                },
              },
            ],
          };
        }
        return {
          contacts: [
            {
              firstName: 'Nadia',
              lastName: 'Mercer',
              emailAddresses: [{ field: 'nadia@example.com' }],
              photo: { url: 'https://gateway.icloud.com/contacts/avatar.jpg' },
            },
          ],
        };
      },
      load: async () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
    };

    const provider = new AppleDevices(fakeAccount);
    const snap = await provider.snapshot();
    expect(snap.devices).toHaveLength(1);
    expect(snap.devices[0]?.ownerName).toBe('Nadia Mercer');
    expect(snap.devices[0]?.imageUrl).toContain('iPhone15%2C2-black/online-infobox__2x.png');
    expect(snap.people).toHaveLength(1);
    expect(snap.people[0]?.name).toBe('Nadia Mercer');
    expect(snap.people[0]?.coord?.lat).toBe(49.28);
    expect(snap.people[0]?.avatarUrl).toMatch(/^data:image\/jpeg;base64,/);
  });

  it('round-trips Apple Notes protobuf with attachments and avoids duplicates on re-sync', async () => {
    const encoded = await encodeAppleNoteProtobuf('Title\n\ufffc\nBody', [
      {
        length: 6,
        paragraphStyle: { styleType: 0, alignment: 0, indentAmount: 0, blockQuote: false },
        fontWeight: 0,
        underlined: false,
        strikethrough: false,
      },
      {
        length: 1,
        fontWeight: 0,
        underlined: false,
        strikethrough: false,
        attachmentInfo: { identifier: 'ATT-1', typeUti: 'com.adobe.pdf' },
      },
      { length: 5, fontWeight: 0, underlined: false, strikethrough: false },
    ]);
    const decoded = await decodeAppleNoteProtobuf(encoded);
    expect(decoded.attachments).toHaveLength(1);
    expect(decoded.attachments[0]?.identifier).toBe('ATT-1');
    expect(decoded.markdown).toContain('{{icloud-att:ATT-1}}');

    const first = applyExternalBatch(
      EMPTY,
      [
        {
          key: 'icloud:note-1',
          title: 'Tax Docs',
          folderName: 'iCloud',
          changeTag: 'tag1',
          markdown: '# Tax Docs\n{{icloud-att:ATT-1}}\nDone',
          created: 1_700_000_000_000,
          edited: 1_700_000_010_000,
          attachmentIds: ['ATT-1'],
        },
      ],
      [
        {
          id: 'ATT-1',
          name: 'Return.pdf',
          mime: 'application/pdf',
          size: 4,
          data: 'data:application/pdf;base64,JVBERg==',
        },
      ],
      1_700_000_010_000,
    );
    expect(first.library.notes).toHaveLength(1);
    expect(
      first.library.notes[0]?.blocks.some(
        (b) => b.type === 'file' && b.file === 'icloud-att:ATT-1',
      ),
    ).toBe(true);

    // Re-syncing the same note (even if an unlinked copy existed) must NOT duplicate.
    const unlinked = {
      ...first.library,
      notes: first.library.notes.map(({ source: _drop, ...n }) => n),
    };
    const second = applyExternalBatch(
      unlinked,
      [
        {
          key: 'icloud:note-1',
          title: 'Tax Docs',
          folderName: 'iCloud',
          changeTag: 'tag2',
          markdown: '# Tax Docs\n{{icloud-att:ATT-1}}\nUpdated',
          created: 1_700_000_000_000,
          edited: 1_700_000_020_000,
          attachmentIds: ['ATT-1'],
        },
      ],
      [],
      1_700_000_020_000,
    );
    expect(second.library.notes).toHaveLength(1);
    expect(second.library.notes[0]?.source?.key).toBe('icloud:note-1');
    expect(second.library.notes[0]?.source?.tag).toBe('tag2');
  });

  it('enforces the 12-hour SRP cooldown so repeated 450s do not trigger sign-in alert spam', async () => {
    const saved = JSON.stringify({
      address: 'user@icloud.com',
      name: 'User',
      person: '1',
      client: 'c1',
      token: 't1',
      trust: 'tr1',
      country: 'US',
      password: 'secret',
      lastSrpAt: Date.now(),
      cookies: { apple: '', icloud: 'X-APPLE-WEBAUTH-TOKEN=x' },
      services: { findme: 'https://p01-fmipweb.icloud.com' },
    });
    let srpInits = 0;
    const fetchFn: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('/signin/init')) srpInits += 1;
      if (url.includes('fmipweb')) return Response.json({}, { status: 450 });
      return Response.json({}, { status: 421 });
    };
    const account = new AppleAccount(
      { get: async () => saved, set: async () => undefined, secure: true },
      vi.fn(),
      { fetchFn },
    );
    const stop = account.start();
    try {
      await new Promise((r) => setTimeout(r, 30));
      await expect(
        account.ask('findme', '/fmipservice/client/web/initClient'),
      ).rejects.toMatchObject({
        problem: 'expired',
      });
      expect(srpInits).toBe(0);
    } finally {
      stop();
    }
  });
});
