/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { resolveColorToCss } from '@kgx/host';
import { colorToken, px } from '@kgx/ir';
import {
  Box,
  Button,
  Canvas,
  Input,
  Modal,
  Row,
  Section,
  Stack,
  Text,
  Toggle,
  useKgxUi,
} from '@kgx/ui';
import { useTranslation } from '../locale/i18n.js';
import { Choice } from '../settings/controls.js';
import { usePort } from '../view/context.js';
import type { MidiPort, MidiStudio } from './midi.js';

/** macOS-parity MIDI Network Setup (RTP-MIDI / AppleMIDI) modal sheet. */
export function MidiNetworkModal({
  midi,
  close,
}: {
  readonly midi: MidiStudio;
  readonly close: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const { sessions, peers } = usePort(midi);
  const [selectedId, setSelectedId] = React.useState(sessions[0]?.id ?? '');
  const [hostInput, setHostInput] = React.useState('');
  const current = sessions.find((s) => s.id === selectedId) ?? sessions[0];

  return (
    <Modal
      open
      title={t('midiNet')}
      onOpenChange={close}
      footer={<Button onClick={close}>{t('done')}</Button>}
    >
      <Stack gapPx={10}>
        <Section header={t('midiSessions')}>
          <Stack gapPx={6}>
            {sessions.map((s) => (
              <Row key={s.id} gapPx={8} align="center" justify="between">
                <Toggle
                  label={`${s.name} (:${s.port})`}
                  isOn={s.enabled}
                  onIsOnChange={(enabled) => midi.updateNetworkSession(s.id, { enabled })}
                />
                <Row gapPx={4}>
                  <Button
                    size="sm"
                    variant={current?.id === s.id ? 'filled' : 'glass'}
                    onClick={() => setSelectedId(s.id)}
                  >
                    {s.bonjourName}
                  </Button>
                  {sessions.length > 1 && (
                    <Button size="sm" onClick={() => midi.removeNetworkSession(s.id)}>
                      ×
                    </Button>
                  )}
                </Row>
              </Row>
            ))}
            <Button
              size="sm"
              onClick={() => {
                const created = midi.addNetworkSession('');
                setSelectedId(created.id);
              }}
            >
              {t('midiAddSession')}
            </Button>
          </Stack>
          {current && (
            <Stack gapPx={6}>
              <Input
                aria-label={t('midiBonjour')}
                placeholder={t('midiBonjour')}
                value={current.bonjourName}
                onChange={(bonjourName) => midi.updateNetworkSession(current.id, { bonjourName })}
              />
              <Choice
                label={t('midiWhoConnect')}
                items={['anyone', 'directory'] as const}
                value={current.allow}
                name={(v) => t(v === 'anyone' ? 'midiAnyone' : 'midiDirOnly')}
                select={(allow) => midi.updateNetworkSession(current.id, { allow })}
              />
            </Stack>
          )}
        </Section>

        <Section header={t('midiDirectory')}>
          <Stack gapPx={6}>
            {peers.map((peer) => (
              <Row key={peer.id} gapPx={8} align="center" justify="between">
                <Stack gapPx={1}>
                  <Text size={12.5} weight={600}>
                    {peer.name}
                  </Text>
                  <Text size={11} tone="secondary">
                    {peer.host}:{peer.port} · {t('midiLatency', { ms: peer.latencyMs.toFixed(1) })}
                  </Text>
                </Stack>
                <Button
                  size="sm"
                  variant={peer.connected ? 'filled' : 'glass'}
                  onClick={() => midi.toggleNetworkPeer(peer.id)}
                >
                  {t(peer.connected ? 'midiDisconnect' : 'midiConnect')}
                </Button>
              </Row>
            ))}
            <Row gapPx={6}>
              <Box style={{ layout: { flexGrow: 1 } }}>
                <Input
                  aria-label={t('midiHostPort')}
                  placeholder={t('midiHostPort')}
                  value={hostInput}
                  onChange={setHostInput}
                />
              </Box>
              <Button
                size="sm"
                disabled={!hostInput.trim()}
                onClick={() => {
                  midi.addNetworkPeer(hostInput);
                  setHostInput('');
                }}
              >
                {t('midiAddHost')}
              </Button>
            </Row>
          </Stack>
        </Section>
      </Stack>
    </Modal>
  );
}

/** macOS-parity Bluetooth MIDI (`Configure Bluetooth…`) modal sheet. */
export function MidiBluetoothModal({
  midi,
  close,
}: {
  readonly midi: MidiStudio;
  readonly close: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const { bleDevices } = usePort(midi);
  return (
    <Modal
      open
      title={t('midiBleTitle')}
      onOpenChange={close}
      footer={<Button onClick={close}>{t('done')}</Button>}
    >
      <Stack gapPx={10}>
        <Text size={12} tone="secondary">
          {t('midiBleHint')}
        </Text>
        <Button size="sm" onClick={() => void midi.scanBleMidi()}>
          {t('midiBleScan')}
        </Button>
        <Section>
          <Stack gapPx={6}>
            {bleDevices.map((dev) => (
              <Row key={dev.id} gapPx={8} align="center" justify="between">
                <Stack gapPx={1}>
                  <Text size={12.5} weight={600}>
                    {dev.name}
                  </Text>
                  <Text size={11} tone="secondary">
                    {t(dev.connected ? 'midiBleConnected' : 'midiBleAvailable')}
                  </Text>
                </Stack>
                <Button
                  size="sm"
                  variant={dev.connected ? 'filled' : 'glass'}
                  onClick={() => midi.toggleBleDevice(dev.id)}
                >
                  {t(dev.connected ? 'midiDisconnect' : 'midiConnect')}
                </Button>
              </Row>
            ))}
          </Stack>
        </Section>
      </Stack>
    </Modal>
  );
}

/** Visual curved Bezier patch cables between MIDI Studio Out/In ports with live activity glow. */
export function MidiPatchCanvas({
  ports,
  links,
  live,
}: {
  readonly ports: readonly MidiPort[];
  readonly links: readonly [string, string][];
  readonly live: Readonly<Record<string, number>>;
}): React.ReactElement | null {
  const { theme } = useKgxUi();
  if (links.length === 0 || ports.length === 0) return null;
  const h = Math.max(72, ports.length * 34);
  const accent = resolveColorToCss(colorToken('accent'), theme, false);
  const activeColor = resolveColorToCss(colorToken('success'), theme, false);
  const labelColor = resolveColorToCss(colorToken('textSecondary'), theme, false);
  return (
    <Box style={{ layout: { width: px(420), height: px(h), overflow: 'hidden' } }}>
      <Canvas
        width={420}
        height={h}
        aria-label="MIDI Patch Cables"
        onDraw={(ctx) => {
          ctx.clearRect(0, 0, 420, h);
          const now = Date.now();
          ctx.font = '500 11px system-ui';
          ports.forEach((p, idx) => {
            const y = idx * 34 + 17;
            ctx.fillStyle = labelColor;
            ctx.textAlign = 'left';
            ctx.fillText(p.name, 4, y + 4, 118);
            ctx.textAlign = 'right';
            ctx.fillText(p.name, 416, y + 4, 118);
          });
          for (const [fromId, toId] of links) {
            const fi = ports.findIndex((p) => p.id === fromId);
            const ti = ports.findIndex((p) => p.id === toId);
            if (fi < 0 || ti < 0) continue;
            const y1 = fi * 34 + 17;
            const y2 = ti * 34 + 17;
            const hot = now - (live[fromId] ?? 0) < 220 || now - (live[toId] ?? 0) < 220;
            ctx.strokeStyle = hot ? activeColor : accent;
            ctx.lineWidth = hot ? 3.5 : 2.2;
            ctx.beginPath();
            ctx.moveTo(126, y1);
            ctx.bezierCurveTo(210, y1, 210, y2, 294, y2);
            ctx.stroke();
          }
        }}
      />
    </Box>
  );
}
