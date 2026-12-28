/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DesktopShell } from '../core/shell.js';
import type { AccessibilityControlsState, ControlCenterState } from './types.js';

export interface ControlLiveStatus {
  readonly active: boolean;
  readonly detail?: string;
}

const ACCESSIBILITY_ID_TO_KEY: Readonly<Record<string, keyof AccessibilityControlsState>> = {
  'vocal-shortcuts': 'vocalShortcuts',
  'live-speech': 'liveSpeech',
  'background-sounds': 'backgroundSounds',
  hearing: 'hearing',
  'live-captions': 'liveCaptions',
  'accessibility-keyboard': 'accessibilityKeyboard',
  'alternate-pointer': 'alternatePointer',
  'full-keyboard-access': 'fullKeyboardAccess',
  'head-pointer': 'headPointer',
  'mouse-keys': 'mouseKeys',
  'slow-keys': 'slowKeys',
  'sticky-keys': 'stickyKeys',
  'switch-control': 'switchControl',
  'voice-control': 'voiceControl',
  'dim-flashing-lights': 'dimFlashingLights',
  'color-filters': 'colorFilters',
  'hover-text': 'hoverText',
  'hover-typing': 'hoverTyping',
  'increase-contrast': 'increaseContrast',
  'invert-colors': 'invertColors',
  'reduce-motion': 'reduceMotion',
  'reduce-transparency': 'reduceTransparency',
  'show-borders': 'showBorders',
  'smart-invert': 'smartInvert',
  voiceover: 'voiceOver',
  zoom: 'zoom',
};

/** Computes live active highlight and subtitle detail for any Control Center tile. */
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

  switch (controlId) {
    case 'wifi': {
      const net = wifi.networks.find((n) => n.connected);
      return {
        active: wifi.available && wifi.enabled,
        detail: !wifi.available ? 'Unavailable' : !wifi.enabled ? 'Off' : (net?.name ?? 'On'),
      };
    }
    case 'bluetooth': {
      const linked = bt.devices.find((d) => d.connected);
      return {
        active: bt.available && bt.enabled,
        detail: !bt.available ? 'Unavailable' : !bt.enabled ? 'Off' : (linked?.name ?? 'On'),
      };
    }
    case 'airdrop':
      return {
        active: cc.display.airdrop !== 'off',
        detail:
          cc.display.airdrop === 'everyone'
            ? 'Everyone'
            : cc.display.airdrop === 'contacts'
              ? 'Contacts Only'
              : 'Off',
      };
    case 'focus':
      return { active: wishes.quiet, detail: wishes.quiet ? 'On' : 'Off' };
    case 'dark-mode':
      return { active: wishes.dark, detail: wishes.dark ? 'Dark' : 'Light' };
    case 'night-shift':
      return { active: cc.display.nightShift, detail: cc.display.nightShift ? 'On' : 'Off' };
    case 'true-tone':
      return { active: cc.display.trueTone, detail: cc.display.trueTone ? 'On' : 'Off' };
    case 'stage-manager':
      return { active: cc.display.stageManager, detail: cc.display.stageManager ? 'On' : 'Off' };
    case 'screen-mirroring':
      return {
        active: cc.display.screenMirroring,
        detail: cc.display.screenMirroring ? 'Active' : 'Off',
      };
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
      return { active: wishes.lock.reducedMotion || cc.accessibility.reduceMotion };
    case 'reduce-transparency':
      return { active: wishes.lock.opaque || cc.accessibility.reduceTransparency };
    case 'increase-contrast':
      return { active: wishes.lock.contrast || cc.accessibility.increaseContrast };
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
  const closeBar = (): void => {
    openStatusPanel?.(null);
    shell.set({ bar: null });
  };

  switch (controlId) {
    case 'wifi':
      ports.wifi.enable(!ports.wifi.state().enabled);
      return;
    case 'bluetooth':
      ports.bluetooth.enable(!ports.bluetooth.state().enabled);
      return;
    case 'airdrop':
      controls.cycleAirDrop();
      return;
    case 'focus':
      shell.wish({ quiet: !wishes.quiet });
      return;
    case 'dark-mode':
      shell.wish({ autoAppearance: false, dark: !wishes.dark });
      return;
    case 'night-shift':
      controls.setDisplayEffect('nightShift', !controls.state().display.nightShift);
      return;
    case 'true-tone':
      controls.setDisplayEffect('trueTone', !controls.state().display.trueTone);
      return;
    case 'stage-manager':
      controls.setDisplayEffect('stageManager', !controls.state().display.stageManager);
      return;
    case 'screen-mirroring':
      controls.setDisplayEffect('screenMirroring', !controls.state().display.screenMirroring);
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
      shell.openWith('settings', ['yuzu://page/General']);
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
      shell.openWith('settings', ['yuzu://page/Keyboard']);
      return;
    case 'voice-memo':
      void controls.toggleVoiceMemo();
      return;
    case 'accessibility-shortcuts':
      closeBar();
      shell.openWith('settings', ['yuzu://page/Accessibility']);
      return;
    case 'reduce-motion': {
      const next = controls.toggleAccessibility('reduceMotion');
      shell.wish({ lock: { ...wishes.lock, reducedMotion: next } });
      return;
    }
    case 'reduce-transparency': {
      const next = controls.toggleAccessibility('reduceTransparency');
      shell.wish({ lock: { ...wishes.lock, opaque: next } });
      return;
    }
    case 'increase-contrast': {
      const next = controls.toggleAccessibility('increaseContrast');
      shell.wish({ lock: { ...wishes.lock, contrast: next }, contrast: next ? 1 : 0 });
      return;
    }
    default: {
      const accKey = ACCESSIBILITY_ID_TO_KEY[controlId];
      if (accKey) controls.toggleAccessibility(accKey);
    }
  }
}
