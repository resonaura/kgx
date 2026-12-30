/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it, vi } from 'vitest';
import { AppleAccount, AppleDevices, AppleError } from '../../src/programs/sync/index.js';

const PHONE = {
  id: 'a1',
  name: 'Pocket',
  deviceClass: 'iPhone',
  deviceDisplayName: 'iPhone 17',
  deviceStatus: '200',
  batteryLevel: 0.42,
  batteryStatus: 'Charging',
  lostModeCapable: true,
  location: { latitude: 48.2, longitude: 16.3, horizontalAccuracy: 12, timeStamp: 5 },
};
const TABLET = {
  id: 'b2',
  name: 'Desk',
  deviceClass: 'iPad',
  deviceStatus: '201',
  batteryLevel: 0,
  batteryStatus: 'Unknown',
  fmlyShare: true,
  prsId: '77',
  location: null,
};

function devices() {
  const account = new AppleAccount({ get: async () => null, set: async () => undefined }, vi.fn());
  vi.spyOn(account, 'has').mockReturnValue(true);
  const ask = vi.spyOn(account, 'ask').mockResolvedValue({
    serverContext: { minTrackLocThresholdInMts: 100, theftLoss: {} },
    userInfo: { membersInfo: { 77: { firstName: 'Sam', lastName: 'Doe' } } },
    content: [PHONE, TABLET, { name: 'nameless' }],
  });
  return { ask, provider: new AppleDevices(account, () => 9) };
}

it('tells the devices of the account and of its family', async () => {
  const { ask, provider } = devices();
  const { devices: found } = await provider.snapshot();
  expect(found).toHaveLength(2);
  expect(found[0]).toMatchObject({
    id: 'apple:a1',
    form: 'phone',
    online: true,
    battery: { level: 42, charging: true },
    coord: { lat: 48.2, lon: 16.3, accuracyM: 12 },
    updatedAt: 5,
    canLock: true,
  });
  expect(found[1]).toMatchObject({ form: 'tablet', group: 'shared', ownerName: 'Sam Doe' });
  expect(found[1]).not.toHaveProperty('battery');
  expect(found[1]).not.toHaveProperty('coord');
  await provider.snapshot();
  expect(ask.mock.lastCall?.[1]).toContain('refreshClient');
});

it('says when Apple did not answer, and plays a sound on the right device', async () => {
  const { ask, provider } = devices();
  await provider.playSound('apple:a1');
  expect(ask.mock.lastCall?.[2]).toMatchObject({ device: 'a1' });
  ask.mockRejectedValueOnce(new AppleError('busy', 'x'));
  expect((await provider.snapshot()).health).toMatchObject({ failed: true, detail: 'busy' });
});
