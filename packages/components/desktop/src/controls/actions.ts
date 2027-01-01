/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { NEARBY_WHILE_MS, type NearbyPort } from '../nearby/port.js';
import { FOCUS_MODE_META } from '../continuity/types.js';
import type { DesktopShell } from '../core/shell.js';
import { linkTo } from '../programs/links.js';
import { nightNow, switchNight, type SightWishes } from '../system/sight.js';
import type { AccessibilityControlsState, ControlCenterState } from './types.js';

export interface ControlLiveStatus {
  readonly active: boolean;
  readonly detail?: string;
}

const ACCESSIBILITY_ID_TO_KEY: Readonly<Record<string, keyof AccessibilityControlsState>> = {
  'background-sounds': 'backgroundSounds',
  'accessibility-keyboard': 'accessibilityKeyboard',
};

/** Opens the settings at one of their pages. */
export const openSettings = (shell: DesktopShell, name: string): void => {
  const installed = shell.ports.apps.state().installed;
  const app = installed.find(({ id }) => id === 'settings' || id.endsWith('.settings'))?.id;
  shell.openWith(app ?? 'settings', [linkTo('page', name)]);
};

/** Computes live active highlight and subtitle detail for any Control Center tile. */
/** No one, everyone for a while, everyone, and from the beginning. */
function nextVisible(nearby: NearbyPort): void {
  const { visible } = nearby.state().wishes;
  if (visible === 'off') nearby.change({ visible: 'while', until: Date.now() + NEARBY_WHILE_MS });
  else nearby.change({ visible: visible === 'while' ? 'everyone' : 'off' });
}

export function resolveControlStatus(
  controlId: string,
  shell: DesktopShell,
  cc: ControlCenterState,
): ControlLiveStatus {
  const wishes = shell.state().wishes;
  const wifi = shell.ports.wifi.state();
  const bt = shell.ports.bluetooth.state();
  const battery = shell.ports.battery.state();
  const sound = shell.ports.sound.state();
  const display = shell.ports.display.state();

  const { sight, solar } = wishes;
  const night = nightNow(sight.night, solar, new Date()).on;

  switch (controlId) {
    case 'wifi': {
      const net = wifi.networks.find((n) => n.connected);
      return {
        active: (wifi.available && wifi.enabled) || wifi.cable !== undefined,
        detail: wifi.cable
          ? 'Ethernet'
          : !wifi.available
            ? 'Unavailable'
            : !wifi.enabled
              ? 'Off'
              : (net?.name ?? 'On'),
      };
    }
    case 'bluetooth': {
      const linked = bt.devices.find((d) => d.connected);
      return {
        active: bt.available && bt.enabled,
        detail: !bt.available ? 'Unavailable' : !bt.enabled ? 'Off' : (linked?.name ?? 'On'),
      };
    }
    // The id is that of layouts that people have arranged before it had this name.
    case 'airdrop': {
      const visible = shell.ports.nearby?.state().wishes.visible;
      return {
        active: visible !== undefined && visible !== 'off',
        detail:
          visible === undefined
            ? 'Unavailable'
            : visible === 'everyone'
              ? 'Everyone'
              : visible === 'while'
                ? '10 Minutes'
                : 'Off',
      };
    }
    case 'phone-mirror': {
      const open = shell.ports.apps
        .state()
        .running.some((id) => id === 'phone-mirror' || id.endsWith('.phone-mirror'));
      return { active: open, detail: open ? 'Active' : 'Ready' };
    }
    case 'focus': {
      const f = shell.ports.focus?.state();
      if (f) {
        return {
          active: f.active && f.modeId !== 'off',
          detail: f.active && f.modeId !== 'off' ? FOCUS_MODE_META[f.modeId].label : 'Off',
        };
      }
      return { active: wishes.quiet, detail: wishes.quiet ? 'On' : 'Off' };
    }
    case 'dark-mode':
      return { active: wishes.dark, detail: wishes.dark ? 'Dark' : 'Light' };
    case 'night-shift':
      return { active: night, detail: night ? 'On' : 'Off' };
    case 'dock-autohide':
      return { active: wishes.dock.autoHide, detail: wishes.dock.autoHide ? 'On' : 'Off' };
    case 'battery':
      return {
        active: battery.charging || battery.plugged,
        detail: battery.available ? `${Math.round(battery.level)}%` : 'N/A',
      };
    case 'low-power':
      return { active: battery.lowPower === true, detail: battery.lowPower ? 'On' : 'Off' };
    case 'display':
      return { active: true, detail: `${Math.round(display.brightness ?? 80)}%` };
    case 'mirroring': {
      const s = shell.ports.cast?.state();
      return { active: !!s?.screen, detail: s?.devices.find((d) => d.id === s.screen?.id)?.name };
    }
    case 'sound':
      return {
        active: !sound.muted && sound.volume > 0,
        detail: sound.muted ? 'Muted' : `${Math.round(sound.volume)}%`,
      };
    case 'keyboard-brightness':
      return {
        active: cc.display.keyboardBrightness > 0,
        detail: `${Math.round(cc.display.keyboardBrightness)}%`,
      };
    case 'now-playing':
      return { active: cc.nowPlaying.playing, detail: cc.nowPlaying.title };
    case 'voice-memo':
      return {
        active: cc.voiceMemo.recording,
        detail: cc.voiceMemo.recording
          ? 'Recording…'
          : cc.voiceMemo.lastDurationSec > 0
            ? `${cc.voiceMemo.lastDurationSec}s saved`
            : 'Ready',
      };
    case 'reduce-motion':
      return { active: wishes.lock.reducedMotion };
    case 'reduce-transparency':
      return { active: wishes.lock.opaque };
    case 'increase-contrast':
      return { active: wishes.lock.contrast };
    case 'invert-colors':
      return { active: sight.invert === 'classic' };
    case 'smart-invert':
      return { active: sight.invert === 'smart' };
    case 'color-filters':
      return { active: sight.filter.kind !== 'none' };
    case 'dim-flashing-lights':
      return { active: sight.dim };
    case 'background-sounds':
      return {
        active: cc.accessibility.backgroundSounds,
        detail: cc.accessibility.backgroundSounds ? cc.accessibility.backgroundSoundKind : 'Off',
      };
    default: {
      const accKey = ACCESSIBILITY_ID_TO_KEY[controlId];
      if (accKey && accKey !== 'backgroundSoundKind') {
        const on = cc.accessibility[accKey];
        return { active: on, detail: on ? 'On' : 'Off' };
      }
      return { active: false };
    }
  }
}

/** Executes the live OS action for any Control Center tile or pinned Menu Bar button. */
export function runControlAction(
  controlId: string,
  shell: DesktopShell,
  openStatusPanel?: (id: string | null) => void,
): void {
  const { ports, controls, capture } = shell;
  const wishes = shell.state().wishes;
  const { sight, solar } = wishes;
  const see = (change: Partial<SightWishes>): void =>
    shell.wish({ sight: { ...sight, ...change } });
  const closeBar = (): void => {
    openStatusPanel?.(null);
    shell.set({ bar: null });
  };

  switch (controlId) {
    case 'mirroring':
      openStatusPanel?.('mirroring');
      return;
    case 'wifi':
      ports.wifi.enable(!ports.wifi.state().enabled);
      return;
    case 'bluetooth':
      ports.bluetooth.enable(!ports.bluetooth.state().enabled);
      return;
    case 'airdrop':
      if (ports.nearby) nextVisible(ports.nearby);
      return;
    case 'phone-mirror': {
      closeBar();
      const installed = ports.apps.state().installed;
      const app = installed.find(
        ({ id }) => id === 'phone-mirror' || id.endsWith('.phone-mirror'),
      )?.id;
      shell.open(app ?? 'phone-mirror');
      return;
    }
    case 'focus':
      if (ports.focus) {
        const cur = ports.focus.state();
        ports.focus.setMode(cur.active ? 'off' : 'dnd', !cur.active, 'yuzu');
      } else {
        shell.wish({ quiet: !wishes.quiet });
      }
      return;
    case 'dark-mode':
      shell.wish({ autoAppearance: false, dark: !wishes.dark });
      return;
    case 'night-shift':
      see({
        night: switchNight(sight.night, solar, !nightNow(sight.night, solar, new Date()).on),
      });
      return;
    case 'invert-colors':
      see({ invert: sight.invert === 'classic' ? 'off' : 'classic' });
      return;
    case 'smart-invert':
      see({ invert: sight.invert === 'smart' ? 'off' : 'smart' });
      return;
    case 'color-filters':
      see({
        filter: { ...sight.filter, kind: sight.filter.kind === 'none' ? 'grayscale' : 'none' },
      });
      return;
    case 'dim-flashing-lights':
      see({ dim: !sight.dim });
      return;
    case 'battery':
      openStatusPanel?.('battery');
      return;
    case 'low-power':
      ports.battery.setLowPower(!ports.battery.state().lowPower);
      return;
    case 'dock-autohide':
      shell.wish({ dock: { ...wishes.dock, autoHide: !wishes.dock.autoHide } });
      return;
    case 'mission-control':
      closeBar();
      shell.command('overview');
      return;
    case 'app-windows':
      closeBar();
      shell.command('app-windows');
      return;
    case 'show-desktop':
      closeBar();
      shell.pressDesktop();
      return;
    case 'tile-left-right':
      closeBar();
      shell.command('left-right');
      return;
    case 'tile-left-corners':
      closeBar();
      shell.command('left-quarters');
      return;
    case 'tile-corners':
      closeBar();
      shell.command('quarters');
      return;
    case 'clock-alarm':
      closeBar();
      shell.openWith('clock', ['yuzu://clock/alarms']);
      return;
    case 'clock-stopwatch':
      closeBar();
      shell.openWith('clock', ['yuzu://clock/stopwatch']);
      return;
    case 'clock-timer':
      closeBar();
      shell.openWith('clock', ['yuzu://clock/timers']);
      return;
    case 'quick-note':
      closeBar();
      shell.open('notes');
      return;
    case 'calculator':
      closeBar();
      shell.open('calculator');
      return;
    case 'print-centre':
      closeBar();
      openSettings(shell, 'General');
      return;
    case 'fast-user-switching':
    case 'lock-screen':
      closeBar();
      shell.leaveSession('lock');
      return;
    case 'display-sleep':
      closeBar();
      controls.setDisplayEffect('displaySleeping', true);
      return;
    case 'screen-saver':
      closeBar();
      controls.setDisplayEffect('screenSaverActive', true);
      return;
    case 'capture-screen':
      closeBar();
      void capture.captureEntireScreen(false);
      return;
    case 'capture-selection':
      closeBar();
      capture.startSelection(false);
      return;
    case 'custom-capture':
      closeBar();
      capture.openHud('capture-window');
      return;
    case 'custom-recording':
      closeBar();
      capture.openHud('record-window');
      return;
    case 'record-screen':
      closeBar();
      capture.openHud('record-screen');
      return;
    case 'record-selection':
      closeBar();
      capture.openHud('record-portion');
      return;
    case 'screenshot-toolbar':
      closeBar();
      capture.openHud();
      return;
    case 'open-app':
      closeBar();
      shell.command('search');
      return;
    case 'run-shortcut':
    case 'menubar-collection':
      closeBar();
      openSettings(shell, 'Keyboard');
      return;
    case 'voice-memo':
      void controls.toggleVoiceMemo();
      return;
    case 'accessibility-shortcuts':
      closeBar();
      openSettings(shell, 'Accessibility');
      return;
    case 'reduce-motion': {
      const next = !wishes.lock.reducedMotion;
      shell.wish({ lock: { ...wishes.lock, reducedMotion: next } });
      return;
    }
    case 'reduce-transparency': {
      const next = !wishes.lock.opaque;
      shell.wish({ lock: { ...wishes.lock, opaque: next } });
      return;
    }
    case 'increase-contrast': {
      const next = !wishes.lock.contrast;
      shell.wish({ lock: { ...wishes.lock, contrast: next }, contrast: next ? 1 : 0 });
      return;
    }
    default: {
      const accKey = ACCESSIBILITY_ID_TO_KEY[controlId];
      if (accKey) controls.toggleAccessibility(accKey);
    }
  }
}
