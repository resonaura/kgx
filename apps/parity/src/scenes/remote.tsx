/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What is used across a room with a remote. */

import {
  Box,
  KgxIcon,
  RemoteButton,
  RemoteItem,
  RemotePanel,
  RemoteScope,
  RemoteSection,
  RemoteShell,
  RemoteStepper,
  RemoteText,
  RemoteTile,
} from '@kgx/ui';
import { px } from '@kgx/ir';
import type { Specimen } from '../../../studio/src/gallery/types.js';

const nothing = () => undefined;
const TABS = [
  { value: 'home', label: 'Home' },
  { value: 'rooms', label: 'Rooms' },
  { value: 'scenes', label: 'Scenes' },
];

export const remote: readonly Specimen[] = [
  {
    name: 'Remote parts',
    render: () => (
      <RemoteScope ariaLabel="Lights" style={{ layout: { display: 'flex', gap: px(12) } }}>
        <RemoteText size={24} weight={700}>
          Read from a sofa
        </RemoteText>
        <RemoteSection title="Living room">
          <RemoteTile
            title="Lamp"
            detail="On, 40%"
            active
            icon={(size) => <KgxIcon name="lightbulb" size={size} />}
            onPress={nothing}
          />
          <RemoteTile title="Fan" detail="Off" onPress={nothing} />
          <RemoteTile title="Blind" detail="Not reachable" dimmed onPress={nothing} />
        </RemoteSection>
        <RemoteSection layout="row">
          <RemoteButton label="Turn off" tone="filled" onPress={nothing} />
          <RemoteButton label="Lock" tone="danger" onPress={nothing} />
          <RemoteButton label="More" onPress={nothing} />
          <RemoteItem ariaLabel="Plain" onPress={nothing}>
            <RemoteText size={13}>Plain</RemoteText>
          </RemoteItem>
        </RemoteSection>
        <RemoteStepper
          label="Brightness"
          value={40}
          min={0}
          max={100}
          step={10}
          format={(value) => `${value}%`}
          lessLabel="Darker"
          moreLabel="Brighter"
          onChange={nothing}
        />
      </RemoteScope>
    ),
  },
  {
    name: 'Remote app',
    render: () => (
      <Box style={{ layout: { position: 'relative', height: px(900) } }}>
        <RemoteShell
          tabs={TABS}
          value="home"
          onChange={nothing}
          tabsLabel="Pages"
          status={<RemoteText size={13}>Our home</RemoteText>}
          overlay={
            <RemotePanel title="Lamp" detail="Living room" onClose={nothing}>
              <RemoteButton label="Turn off" wide onPress={nothing} />
            </RemotePanel>
          }
        >
          <RemoteSection title="Favorites">
            <RemoteTile title="Lamp" detail="On" active onPress={nothing} />
            <RemoteTile title="Fan" detail="Off" onPress={nothing} />
          </RemoteSection>
        </RemoteShell>
      </Box>
    ),
  },
];
