/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  Canvas,
  Input,
  KgxIcon,
  LabeledContent,
  Picker,
  Row,
  Section,
  Stack,
  Text,
  Toggle,
} from '@kgx/ui';
import {
  FOCUS_MODES,
  FOCUS_MODE_META,
  type FocusModeId,
  type FocusOutboundTrigger,
  type FocusPort,
} from '../continuity/types.js';
import { encodeQrMatrix } from '../continuity/qr.js';
import { useTranslation } from '../locale/i18n.js';
import { usePort } from '../view/context.js';

const QR_PX = 164;

function QrCanvas({ payload }: { readonly payload: string }): React.ReactElement {
  const matrix = React.useMemo(() => encodeQrMatrix(payload), [payload]);
  const draw = React.useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const quiet = 2;
      const total = matrix.size + quiet * 2;
      const cell = QR_PX / total;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, QR_PX, QR_PX);
      ctx.fillStyle = '#111111';
      for (let r = 0; r < matrix.size; r += 1) {
        const row = matrix.modules[r];
        if (!row) continue;
        for (let c = 0; c < matrix.size; c += 1) {
          if (!row[c]) continue;
          const x = Math.floor((c + quiet) * cell);
          const y = Math.floor((r + quiet) * cell);
          const w = Math.ceil((c + quiet + 1) * cell) - x;
          const h = Math.ceil((r + quiet + 1) * cell) - y;
          ctx.fillRect(x, y, w, h);
        }
      }
    },
    [matrix],
  );
  return (
    <Box
      role="img"
      ariaLabel="Focus sync QR code"
      style={{
        layout: { width: px(QR_PX), height: px(QR_PX), flexShrink: 0, overflow: 'hidden' },
        corners: corners(12, 'superellipse'),
        material: new SolidMaterial(colorToken('surface')),
      }}
    >
      <Canvas width={QR_PX} height={QR_PX} onDraw={draw} />
    </Box>
  );
}

const TRIGGERS: readonly { readonly value: FocusOutboundTrigger; readonly label: string }[] = [
  { value: 'none', label: 'Receive Only (Webhook)' },
  { value: 'bluetooth', label: 'Local Bluetooth Trigger (Offline)' },
  { value: 'smtp_email', label: 'Remote Silent Email (SMTP)' },
  { value: 'self_message', label: 'Self-Message via Messages' },
  { value: 'haus', label: 'Local Haus Mesh Webhook' },
];

export function FocusPage({
  focus,
  copy,
}: {
  readonly focus: FocusPort;
  readonly copy?: (text: string) => void;
}): React.ReactElement {
  const t = useTranslation();
  const state = usePort(focus);
  const [newApp, setNewApp] = React.useState('');
  const [newContact, setNewContact] = React.useState('');
  const [btAddr, setBtAddr] = React.useState(state.btDeviceAddress);
  const [hausUrl, setHausUrl] = React.useState(state.hausUrl);
  const [smtpHost, setSmtpHost] = React.useState(state.smtp.host);
  const [smtpPort, setSmtpPort] = React.useState(String(state.smtp.port || 587));
  const [smtpFrom, setSmtpFrom] = React.useState(state.smtp.from);
  const [smtpTo, setSmtpTo] = React.useState(state.smtp.to);
  const [copiedNote, setCopiedNote] = React.useState('');

  React.useEffect(() => {
    setBtAddr(state.btDeviceAddress);
    setHausUrl(state.hausUrl);
    setSmtpHost(state.smtp.host);
    setSmtpPort(String(state.smtp.port || 587));
    setSmtpFrom(state.smtp.from);
    setSmtpTo(state.smtp.to);
  }, [
    state.btDeviceAddress,
    state.hausUrl,
    state.smtp.host,
    state.smtp.port,
    state.smtp.from,
    state.smtp.to,
  ]);

  const baseHost = state.hausUrl.trim()
    ? state.hausUrl.trim().replace(/\/+$/, '')
    : `http://yuzuos.local:${state.webhookPort}`;
  const syncUrl = `${baseHost}/api/v1/focus/sync`;
  const currentUrl = `${baseHost}/api/v1/focus/current`;
  const qrPayload = React.useMemo(
    () => JSON.stringify({ sync: syncUrl, current: currentUrl, token: state.webhookToken }),
    [syncUrl, currentUrl, state.webhookToken],
  );

  const copyValue = (label: string, value: string): void => {
    copy?.(value);
    setCopiedNote(`Copied ${label}`);
    setTimeout(() => setCopiedNote(''), 2000);
  };

  const addAllowedApp = (): void => {
    const clean = newApp.trim();
    if (!clean) return;
    if (!state.allowedApps.includes(clean)) {
      focus.configure({ allowedApps: [...state.allowedApps, clean] });
    }
    setNewApp('');
  };

  const addAllowedContact = (): void => {
    const clean = newContact.trim();
    if (!clean) return;
    if (!state.allowedContacts.includes(clean)) {
      focus.configure({ allowedContacts: [...state.allowedContacts, clean] });
    }
    setNewContact('');
  };

  const saveOutbound = (): void => {
    focus.configure({
      btDeviceAddress: btAddr.trim(),
      hausUrl: hausUrl.trim(),
      smtp: {
        host: smtpHost.trim(),
        port: Math.max(1, Number.parseInt(smtpPort, 10) || 587),
        from: smtpFrom.trim(),
        to: smtpTo.trim(),
        username: smtpFrom.trim(),
      },
    });
  };

  return (
    <>
      <Section
        header={t('Focus')}
        footer="Choose a Focus mode to silence notifications across YuzuOS. Allowed apps and contacts still break through."
      >
        <Row gapPx={8} wrap>
          {FOCUS_MODES.map((id: FocusModeId) => {
            const active = state.modeId === id && (id === 'off' ? !state.active : state.active);
            const meta = FOCUS_MODE_META[id];
            return (
              <Button
                key={id}
                size="sm"
                variant={active ? 'primary' : 'secondary'}
                onPress={() => focus.setMode(id, id !== 'off', 'yuzu')}
              >
                <Row gapPx={6} align="center">
                  <KgxIcon name={meta.icon} size={13} />
                  <Text size={12} weight={active ? 600 : 500}>
                    {meta.label}
                  </Text>
                </Row>
              </Button>
            );
          })}
        </Row>
        <Toggle
          label="Share Focus Status"
          description="Publish silenced status via StatusKit so contacts see Notifications Silenced in chat threads."
          isOn={state.shareStatus}
          onIsOnChange={(shareStatus) => focus.configure({ shareStatus })}
        />
        <LabeledContent label="Last Sync Origin">
          <Text size={12} tone="secondary">
            {`${state.origin.toUpperCase()} · ${state.suppressedEchoes} echo loops suppressed`}
          </Text>
        </LabeledContent>
      </Section>

      <Section header="Allowed Notifications">
        <Stack gapPx={8}>
          <Text size={12} tone="secondary">
            Apps allowed during Focus
          </Text>
          <Row gapPx={6} wrap>
            {state.allowedApps.map((app) => (
              <Button
                key={app}
                size="sm"
                onPress={() =>
                  focus.configure({ allowedApps: state.allowedApps.filter((a) => a !== app) })
                }
              >
                {`${app} ×`}
              </Button>
            ))}
          </Row>
          <Row gapPx={8}>
            <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
              <Input
                fullWidth
                aria-label="Allow app identifier"
                placeholder="App ID (e.g. messages, calendar)"
                value={newApp}
                onChange={setNewApp}
                onSubmit={addAllowedApp}
              />
            </Box>
            <Button size="sm" onPress={addAllowedApp}>
              Add App
            </Button>
          </Row>
          <Text size={12} tone="secondary">
            Contacts allowed during Focus
          </Text>
          <Row gapPx={6} wrap>
            {state.allowedContacts.length === 0 ? (
              <Text size={12} tone="secondary">
                No contact exceptions yet.
              </Text>
            ) : (
              state.allowedContacts.map((contact) => (
                <Button
                  key={contact}
                  size="sm"
                  onPress={() =>
                    focus.configure({
                      allowedContacts: state.allowedContacts.filter((c) => c !== contact),
                    })
                  }
                >
                  {`${contact} ×`}
                </Button>
              ))
            )}
          </Row>
          <Row gapPx={8}>
            <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
              <Input
                fullWidth
                aria-label="Allow contact handle"
                placeholder="Phone or email (+15550104821)"
                value={newContact}
                onChange={setNewContact}
                onSubmit={addAllowedContact}
              />
            </Box>
            <Button size="sm" onPress={addAllowedContact}>
              Add Contact
            </Button>
          </Row>
        </Stack>
      </Section>

      <Section
        header="Sync with Phone"
        footer="Personal Automations on your phone call POST /api/v1/focus/sync with Bearer token when Focus turns on or off. Outbound triggers mirror YuzuOS Focus changes back to your phone with a 5-second anti-loop window."
      >
        <Picker<FocusOutboundTrigger>
          label="Outbound Trigger"
          selection={state.outboundTrigger}
          options={TRIGGERS}
          onSelectionChange={(outboundTrigger) => focus.configure({ outboundTrigger })}
        />
        {state.outboundTrigger === 'bluetooth' && (
          <Row gapPx={8}>
            <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
              <Input
                fullWidth
                aria-label="Paired phone Bluetooth MAC"
                placeholder="Paired Phone MAC (AA:BB:CC:DD:EE:FF)"
                value={btAddr}
                onChange={setBtAddr}
                onSubmit={saveOutbound}
              />
            </Box>
            <Button size="sm" onPress={saveOutbound}>
              Save
            </Button>
          </Row>
        )}
        {state.outboundTrigger === 'smtp_email' && (
          <Stack gapPx={6}>
            <Row gapPx={8}>
              <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
                <Input
                  fullWidth
                  aria-label="SMTP Host"
                  placeholder="SMTP host (smtp.example.com)"
                  value={smtpHost}
                  onChange={setSmtpHost}
                />
              </Box>
              <Box style={{ layout: { width: px(88) } }}>
                <Input
                  fullWidth
                  aria-label="SMTP Port"
                  placeholder="587"
                  value={smtpPort}
                  onChange={setSmtpPort}
                />
              </Box>
            </Row>
            <Row gapPx={8}>
              <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
                <Input
                  fullWidth
                  aria-label="Sender address"
                  placeholder="From email"
                  value={smtpFrom}
                  onChange={setSmtpFrom}
                />
              </Box>
              <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
                <Input
                  fullWidth
                  aria-label="Recipient address"
                  placeholder="To phone inbox"
                  value={smtpTo}
                  onChange={setSmtpTo}
                />
              </Box>
              <Button size="sm" onPress={saveOutbound}>
                Save
              </Button>
            </Row>
          </Stack>
        )}
        {state.outboundTrigger === 'haus' && (
          <Row gapPx={8}>
            <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
              <Input
                fullWidth
                aria-label="Haus Hub URL"
                placeholder="http://haus.local:8787"
                value={hausUrl}
                onChange={setHausUrl}
                onSubmit={saveOutbound}
              />
            </Box>
            <Button size="sm" onPress={saveOutbound}>
              Save
            </Button>
          </Row>
        )}

        <Row gapPx={16} align="start" style={{ layout: { padding: insets(8, 0) } }}>
          <QrCanvas payload={qrPayload} />
          <Stack gapPx={6} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            <Text size={13} weight={600}>
              Phone Shortcuts Setup Wizard
            </Text>
            <Text size={12} tone="secondary">
              1. Scan the QR code or copy the Webhook URL and Bearer token below.
            </Text>
            <Text size={12} tone="secondary">
              2. In Shortcuts → Automation, add Personal Automations for each Focus mode (Run
              Immediately) sending POST JSON {'{"mode":"work","active":true,"origin":"ios"}'} to the
              Sync URL.
            </Text>
            <Text size={12} tone="secondary">
              3. For outbound mirroring, trigger GET {currentUrl} and apply Set Focus.
            </Text>
            <Row gapPx={6} wrap>
              <Button size="sm" onPress={() => copyValue('Sync URL', syncUrl)}>
                Copy Sync URL
              </Button>
              <Button size="sm" onPress={() => copyValue('Webhook Token', state.webhookToken)}>
                Copy Token
              </Button>
              <Button size="sm" onPress={() => focus.configure({ rotateToken: true })}>
                Rotate Token
              </Button>
            </Row>
            {copiedNote !== '' && (
              <Text size={11} tone="secondary">
                {copiedNote}
              </Text>
            )}
          </Stack>
        </Row>
      </Section>
    </>
  );
}
