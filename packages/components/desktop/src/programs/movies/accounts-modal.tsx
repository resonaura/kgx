/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { pct, px } from '@kgx/ir';
import {
  AlertDialog,
  Box,
  Button,
  Chip,
  Input,
  Row,
  Section,
  SecureField,
  SegmentedControl,
  Stack,
  Text,
  ToggleButton,
} from '@kgx/ui';
import { CINEMA_PILL_INK, CINEMA_PRIMARY_BUTTON_STYLE } from './cards.js';
import { Pairing } from './pairing.js';
import type { MoviesSession, MoviesState } from './session.js';
import type { CinemaLanguageCode } from './types.js';

const LANG_CHOICES: readonly { readonly code: CinemaLanguageCode; readonly label: string }[] = [
  { code: 'en', label: 'EN' },
  { code: 'uk', label: 'UK' },
  { code: 'ru', label: 'RU' },
  { code: 'de', label: 'DE' },
  { code: 'fr', label: 'FR' },
  { code: 'es', label: 'ES' },
  { code: 'pl', label: 'PL' },
];

function toggleOrdered(
  list: readonly CinemaLanguageCode[],
  code: CinemaLanguageCode,
): CinemaLanguageCode[] {
  return list.includes(code) ? list.filter((c) => c !== code) : [...list, code];
}

function LanguagePriorityRow({
  label,
  hint,
  selected,
  emptyLabel,
  extraChip,
  onToggle,
  onClear,
}: {
  readonly label: string;
  readonly hint: string;
  readonly selected: readonly CinemaLanguageCode[];
  readonly emptyLabel: string;
  readonly extraChip?: React.ReactNode;
  readonly onToggle: (code: CinemaLanguageCode) => void;
  readonly onClear: () => void;
}): React.ReactElement {
  return (
    <Stack gapPx={5}>
      <Row justify="between" align="center">
        <Text size={12.5} weight={600}>{label}</Text>
        <Text size={11} tone="muted">{hint}</Text>
      </Row>
      <Row gapPx={5} wrap>
        <ToggleButton size="sm" isSelected={selected.length === 0} onPress={onClear}>
          {emptyLabel}
        </ToggleButton>
        {extraChip}
        {LANG_CHOICES.map((opt) => {
          const idx = selected.indexOf(opt.code);
          return (
            <ToggleButton key={opt.code} size="sm" isSelected={idx >= 0} onPress={() => onToggle(opt.code)}>
              {idx >= 0 && selected.length > 1 ? `${idx + 1}. ${opt.label}` : opt.label}
            </ToggleButton>
          );
        })}
      </Row>
    </Stack>
  );
}

/** Neutral Cinema Settings sheet for ordered multi-language preferences and Sources. */
export function CinemaSettingsModal({
  state,
  session,
}: {
  readonly state: MoviesState;
  readonly session: MoviesSession;
}): React.ReactElement | null {
  if (!state.settingsOpen) return null;
  const { preferences, accounts } = state;
  const sourcesSummary = [
    accounts.jellyfinConnected ? 'Jellyfin' : null,
    accounts.cubConnected ? 'Extensions' : null,
    accounts.localFolders.length > 0 ? `${accounts.localFolders.length} folder${accounts.localFolders.length === 1 ? '' : 's'}` : null,
  ]
    .filter(Boolean)
    .join(' · ') || 'No sources connected';

  return (
    <AlertDialog open dismissible onOpenChange={(open) => { if (!open) session.setSettingsOpen(false); }} title="Cinema Settings"
      actions={<Row justify="end" gapPx={8}><Button variant="secondary" style={CINEMA_PRIMARY_BUTTON_STYLE} onPress={() => session.setSettingsOpen(false)}><Text size={13} weight={700} style={{ typography: { color: CINEMA_PILL_INK } }}>Done</Text></Button></Row>}
      style={{ layout: { width: px(500) } }}>
      <Stack gapPx={14} style={{ layout: { width: pct(100), minWidth: px(0) } }}>
        <Section header="Languages (select in priority order)">
          <Stack gapPx={12} style={{ layout: { width: pct(100) } }}>
            <LanguagePriorityRow
              label="Artwork & Titles"
              hint={preferences.artworkLangs.length ? preferences.artworkLangs.map((c) => c.toUpperCase()).join(' → ') : 'System'}
              selected={preferences.artworkLangs}
              emptyLabel="Auto"
              onClear={() => session.setPreferences({ artworkLangs: [] })}
              onToggle={(code) => session.setPreferences({ artworkLangs: toggleOrdered(preferences.artworkLangs, code) })}
            />
            <LanguagePriorityRow
              label="Audio / Voiceover"
              hint={preferences.audioLangs.length ? preferences.audioLangs.map((c) => c.toUpperCase()).join(' → ') : 'Original / Auto'}
              selected={preferences.audioLangs}
              emptyLabel="Auto"
              onClear={() => session.setPreferences({ audioLangs: [] })}
              onToggle={(code) => session.setPreferences({ audioLangs: toggleOrdered(preferences.audioLangs, code) })}
            />
            <LanguagePriorityRow
              label="Subtitles"
              hint={
                preferences.subtitleMode === 'off'
                  ? 'Off'
                  : preferences.subtitleLangs.length
                    ? preferences.subtitleLangs.map((c) => c.toUpperCase()).join(' → ')
                    : 'Auto'
              }
              selected={preferences.subtitleMode === 'custom' ? preferences.subtitleLangs : []}
              emptyLabel="Auto"
              extraChip={
                <ToggleButton
                  size="sm"
                  isSelected={preferences.subtitleMode === 'off'}
                  onPress={() => session.setPreferences({ subtitleMode: 'off', subtitleLangs: [] })}
                >
                  Off
                </ToggleButton>
              }
              onClear={() => session.setPreferences({ subtitleMode: 'auto', subtitleLangs: [] })}
              onToggle={(code) => {
                const next = toggleOrdered(preferences.subtitleLangs, code);
                session.setPreferences({ subtitleMode: next.length ? 'custom' : 'auto', subtitleLangs: next });
              }}
            />
          </Stack>
        </Section>

        <Section header="Metadata & Artwork">
          <Row justify="between" align="center" gapPx={12}>
            <Stack gapPx={1} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
              <Text size={12.5} weight={600}>Resolve externally</Text>
              <Text size={11} tone="muted">Fetch posters & titles via IMDb/Cinemeta instead of Jellyfin</Text>
            </Stack>
            <ToggleButton
              size="sm"
              isSelected={preferences.resolveMetadataExternally}
              onPress={() => session.setPreferences({ resolveMetadataExternally: !preferences.resolveMetadataExternally })}
            >
              {preferences.resolveMetadataExternally ? 'On' : 'Off'}
            </ToggleButton>
          </Row>
        </Section>

        <Section header="Sources & Accounts">
          <Row justify="between" align="center" gapPx={12}>
            <Text size={12.5} tone="muted" style={{ layout: { flexGrow: 1, minWidth: px(0) }, typography: { truncate: true } }}>{sourcesSummary}</Text>
            <Button variant="secondary" size="sm" onPress={() => { session.setSettingsOpen(false); session.setAccountsOpen(true); }}>Manage Sources…</Button>
          </Row>
        </Section>
      </Stack>
    </AlertDialog>
  );
}

type AccountTab = 'jellyfin' | 'cub' | 'folders';

const FULL_FIELD_STYLE = { layout: { width: pct(100) } } as const;
const SUBMIT_BTN_STYLE = { layout: { width: pct(100), height: px(38) } } as const;
const INLINE_BTN_STYLE = { layout: { flexShrink: 0, height: px(38) } } as const;

/**
 * Native `@kgx/ui` `AlertDialog` for connecting Jellyfin, `cub.best` + headless Lampa plugins,
 * and Local Media Folders (using `SegmentedControl`, `Section`, `Input`, and `SecureField`).
 */
export function AccountsModal({
  state,
  session,
}: {
  readonly state: MoviesState;
  readonly session: MoviesSession;
}): React.ReactElement | null {
  const [tab, setTab] = React.useState<AccountTab>('jellyfin');
  const [jfServer, setJfServer] = React.useState(
    state.accounts.jellyfinServer ?? '',
  );
  const [jfUser, setJfUser] = React.useState(state.accounts.jellyfinUser ?? '');
  const [jfPass, setJfPass] = React.useState('');
  const [mirrors,setMirrors]=React.useState<readonly string[]>([]);
  const [mirror,setMirror]=React.useState<string|undefined>();
  const [cubCode, setCubCode] = React.useState('');
  const [pluginUrl, setPluginUrl] = React.useState('');
  const [folderPath, setFolderPath] = React.useState('');
  const [notice, setNotice] = React.useState<string | null>(null);

  React.useEffect(()=>{
    if(!state.accountsOpen){
      setCubCode('');setJfPass('');setNotice(null);return;
    }
    if(tab==='cub'&&session.pairing){
      let active=true;
      void session.pairing.mirrors().then(list=>{if(active)setMirrors(list);},e=>{if(active)setNotice(String(e));});
      return ()=>{active=false;};
    }
  },[state.accountsOpen,tab,session]);
  if (!state.accountsOpen) return null;

  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) session.setAccountsOpen(false);
      }}
      title="Cinema Sources & Accounts"
      actions={
        <Row justify="end" gapPx={8}>
          <Button
            variant="secondary"
            style={CINEMA_PRIMARY_BUTTON_STYLE}
            onPress={() => session.setAccountsOpen(false)}
          >
            <Text size={13} weight={700} style={{ typography: { color: CINEMA_PILL_INK } }}>
              Done
            </Text>
          </Button>
        </Row>
      }
      style={{ layout: { width: px(500) } }}
    >
      <Stack gapPx={14} style={{ layout: { width: pct(100), minWidth: px(0) } }}>
        <Text size={12} tone="secondary">
          Connect a media server, online extensions or a local folder.
        </Text>

        <SegmentedControl<AccountTab>
          size="sm"
          even
          aria-label="Source provider"
          value={tab}
          options={[
            { value: 'jellyfin', label: 'Jellyfin' },
            { value: 'cub', label: 'Extensions' },
            { value: 'folders', label: 'Local Folders' },
          ]}
          onValueChange={next=>{setNotice(null);setTab(next);}}
        />

        {notice && (
          <Chip size="md" variant="secondary">
            {notice}
          </Chip>
        )}

        {tab === 'jellyfin' && (
          <Section header="Jellyfin Server">
            <Stack gapPx={10} style={{ layout: { width: pct(100), minWidth: px(0) } }}>
              {state.accounts.jellyfinConnected ? (
                <Row justify="between" align="center" gapPx={10}>
                  <Stack gapPx={2} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
                    <Text size={13} weight={600}>
                      {state.accounts.jellyfinUser ?? 'Connected'}
                    </Text>
                    <Text size={11.5} tone="muted" style={{ typography: { truncate: true } }}>
                      {state.accounts.jellyfinServer ?? ''}
                    </Text>
                  </Stack>
                  <Button
                    variant="secondary"
                    size="sm"
                    onPress={() => void session.logoutJellyfin()}
                  >
                    Disconnect
                  </Button>
                </Row>
              ) : (
                <>
                  <Input
                    placeholder="Server URL (http://nas.local:8096)"
                    value={jfServer}
                    onValueChange={setJfServer}
                    fullWidth
                    style={FULL_FIELD_STYLE}
                  />
                  <Pairing provider="jellyfin" session={session} serverUrl={jfServer} onNotice={setNotice}/>
                  <Input
                    placeholder="Username"
                    value={jfUser}
                    onValueChange={setJfUser}
                    fullWidth
                    style={FULL_FIELD_STYLE}
                  />
                  <SecureField
                    placeholder="Password"
                    value={jfPass}
                    onChange={setJfPass}
                    style={FULL_FIELD_STYLE}
                  />
                  <Button
                    variant="primary"
                    size="md"
                    style={SUBMIT_BTN_STYLE}
                    onPress={() =>
                      void session
                        .loginJellyfin(jfServer, jfUser, jfPass)
                        .then(() => {setJfPass('');setNotice('Jellyfin connected.');})
                        .catch((e) => setNotice(`Jellyfin error: ${String(e)}`))
                    }
                  >
                    Connect Jellyfin
                  </Button>
                </>
              )}
            </Stack>
          </Section>
        )}

        {tab === 'cub' && (
          <Stack gapPx={12} style={{ layout: { width: pct(100), minWidth: px(0) } }}>
            <Section header="CUB Account (cub.best)">
              <Stack gapPx={10} style={{ layout: { width: pct(100), minWidth: px(0) } }}>
                {state.accounts.cubConnected ? (
                  <Row justify="between" align="center" gapPx={10}>
                    <Stack gapPx={2} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
                      <Text size={13} weight={600}>
                        {state.accounts.cubEmail ?? 'Signed In'}
                      </Text>
                      <Text size={11.5} tone="muted">
                        {state.accounts.cubMirror ?? 'CUB'} · {state.accounts.cubFixed?'Fixed':'Automatic'}
                      </Text>
                    </Stack>
                    <Button variant="ghost" size="sm" onPress={()=>void session.refreshAccount('cub').then(()=>setNotice('Synced'),e=>setNotice(String(e)))}>Sync</Button>
                    <Button variant="secondary" size="sm" onPress={() => void session.logoutCub().catch(e=>setNotice(String(e)))}>
                      Sign Out
                    </Button>
                  </Row>
                ) : (
                  <>
                    {mirrors.length>0&&<Button variant="ghost" size="sm" onPress={()=>setMirror(prev=>prev?mirrors[mirrors.indexOf(prev)+1]:mirrors[0])}>
                      {mirror?'Mirror · '+mirror:'Mirror · Automatic'}
                    </Button>}
                    <Pairing provider="cub" session={session} mirror={mirror} onNotice={setNotice}/>
                    <Row align="center" gapPx={8}>
                      <Box style={{layout:{flexGrow:1,minWidth:px(0)}}}>
                        <Input placeholder="6-digit code from cub.best/add" value={cubCode} onValueChange={setCubCode} fullWidth style={FULL_FIELD_STYLE}/>
                      </Box>
                      <Button variant="secondary" disabled={!/^\d{6}$/.test(cubCode.trim())} onPress={()=>void session.loginCub({deviceCode:cubCode.trim(),mirror}).then(()=>{setCubCode('');setNotice('Connected');},e=>setNotice(String(e)))}>
                        Sign In
                      </Button>
                    </Row>
                  </>
                )}
              </Stack>
            </Section>

            <Section header="Online Extensions">
              <Stack gapPx={8} style={{ layout: { width: pct(100), minWidth: px(0) } }}>
                {state.accounts.lampaPlugins.map((pl) => (
                  <Row key={pl.url} justify="between" align="center" gapPx={8}>
                    <Stack gapPx={0} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
                      <Text size={12.5} weight={600} style={{ typography: { truncate: true } }}>
                        {`${pl.name} (${pl.source})`}
                      </Text>
                      <Text size={11} tone="muted" style={{ typography: { truncate: true } }}>
                        {pl.url.split(/[?#]/)[0]}
                      </Text>
                    </Stack>
                    <Button
                      variant="ghost"
                      size="sm"
                      onPress={() =>
                        void session.saveLampaPlugins(
                          state.accounts.lampaPlugins.filter((p) => p.url !== pl.url),
                        )
                      }
                    >
                      Remove
                    </Button>
                  </Row>
                ))}
                <Row gapPx={8} align="center" style={{ layout: { width: pct(100) } }}>
                  <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
                    <Input
                      placeholder="Extension URL (https://…)"
                      value={pluginUrl}
                      onValueChange={setPluginUrl}
                      fullWidth
                      style={FULL_FIELD_STYLE}
                    />
                  </Box>
                  <Button
                    variant="secondary"
                    size="md"
                    style={INLINE_BTN_STYLE}
                    onPress={() => {
                      const url = pluginUrl.trim();
                      if (!url) return;
                      void session.saveLampaPlugins([
                        ...state.accounts.lampaPlugins,
                        {
                          url,
                          name: url.split('/').pop() ?? 'Plugin',
                          enabled: true,
                          source: 'manual',
                        },
                      ]);
                      setPluginUrl('');
                    }}
                  >
                    Add
                  </Button>
                </Row>
              </Stack>
            </Section>
          </Stack>
        )}

        {tab === 'folders' && (
          <Section header="Local Media Folders">
            <Stack gapPx={8} style={{ layout: { width: pct(100), minWidth: px(0) } }}>
              {state.accounts.localFolders.map((dir) => (
                <Row
                  key={dir}
                  justify="between"
                  align="center"
                  gapPx={8}
                  style={{ layout: { width: pct(100) } }}
                >
                  <Text
                    size={12.5}
                    style={{
                      layout: { flexGrow: 1, minWidth: px(0) },
                      typography: { truncate: true },
                    }}
                  >
                    {dir}
                  </Text>
                  <Button
                    variant="ghost"
                    size="sm"
                    onPress={() =>
                      void session.saveLocalFolders(
                        state.accounts.localFolders.filter((d) => d !== dir),
                      )
                    }
                  >
                    Remove
                  </Button>
                </Row>
              ))}
              <Row gapPx={8} align="center" style={{ layout: { width: pct(100) } }}>
                <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
                  <Input
                    placeholder="/home/user/Videos/Movies"
                    value={folderPath}
                    onValueChange={setFolderPath}
                    fullWidth
                    style={FULL_FIELD_STYLE}
                  />
                </Box>
                <Button
                  variant="secondary"
                  size="md"
                  style={INLINE_BTN_STYLE}
                  onPress={() => {
                    const dir = folderPath.trim();
                    if (!dir) return;
                    void session.saveLocalFolders([...state.accounts.localFolders, dir]);
                    setFolderPath('');
                  }}
                >
                  Add Folder
                </Button>
              </Row>
            </Stack>
          </Section>
        )}
      </Stack>
    </AlertDialog>
  );
}
