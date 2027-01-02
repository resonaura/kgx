/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Display, DisplayChange, DisplaysState } from '../displays/arrange.js';
import type { BluetoothMore } from '../bluetooth/port.js';
import type { ColorMatrix } from '../system/colors.js';
import type { WifiMore } from '../wireless/wifi.js';
import type { ReactNode } from 'react';
import type { FileDialogsPort } from './dialogs.js';
import type { SearchPort } from './search.js';
import type { DesktopShell } from './shell.js';
import type { SystemDialogsPort } from './system-dialogs.js';
import type { SystemMenusPort } from '../system/menus.js';
import type { WidgetsPort } from '../widgets/core/store.js';
import type { CaptureBackend } from '../capture/types.js';
import type { ClipboardPort } from '../clipboard/types.js';
import type { AudioFxPort, CameraFxPort, MediaPrivacyPort, PrivacyPort } from '../privacy/ports.js';
import type { ContinuityPort, FocusPort } from '../continuity/types.js';
import type { IconAppearance, IconTintColor } from '@kgx/icons';
import type {
  BarMenu,
  BatteryState,
  BluetoothState,
  DisplayState,
  InputSource,
  ShellIcon,
  ShellNotification,
  SoundState,
  WifiState,
} from '@kgx/shell';
import type { ClientWindowState, Compositor } from '@kgx/spaces';

/** What a part of the system tells: a state that is the same object until it changes. */
export interface Port<State> {
  readonly state: () => State;
  readonly subscribe: (listener: () => void) => () => void;
}

export interface AppEntry {
  readonly id: string;
  readonly name: string;
  readonly keywords?: readonly string[];
  /** What it is for, in the words of the desktop entries: `Utility`, `Game`. */
  readonly categories?: readonly string[];
  readonly removable?: boolean;
}

/** Something about programs that the person has to know, or to decide where there is an action. */
export interface AppQuestion {
  readonly title: string;
  readonly text: string;
  /** What the button says that agrees. */
  readonly action?: string;
}

export interface AppsState {
  readonly installed: readonly AppEntry[];
  /** The programs that run, also those without a window. */
  readonly running: readonly string[];
  readonly question?: AppQuestion;
}

/** A disk beside that of the system. */
export interface Volume {
  readonly id: string;
  readonly name: string;
  readonly kind: 'disk' | 'removable' | 'network';
  /** It opens only with a password. */
  readonly locked?: boolean;
  /** Where its files are; none while it is not open. */
  readonly path?: string;
  /** In bytes. */
  readonly size?: number;
  readonly ejectable: boolean;
  /** Of a disk in a network: `smb://server/share`. */
  readonly address?: string;
}

/** Who a server lets in. */
export interface Login {
  readonly user: string;
  readonly password: string;
}

/** A server that nobody here has met: only the person can say whether it is the right one. */
export class StrangeServerError extends Error {
  override readonly name = 'StrangeServerError';
}

export interface VolumesPort extends Port<readonly Volume[]> {
  /** Opens the disk and says where its files are. */
  readonly mount: (id: string, password?: string) => Promise<string>;
  /** Writes what is left, closes the disk, and lets it be taken out. */
  readonly eject: (id: string) => Promise<void>;
  /** Without a login the person comes as a guest, or with what the system keeps of them. */
  /** `trusted` lets in a server that failed with a `StrangeServerError` before. */
  readonly connect: (address: string, login?: Login, trusted?: boolean) => Promise<string>;
}

/** How the person wants the icons of programs. */
export interface IconLook {
  readonly appearance: IconAppearance;
  readonly tint: IconTintColor;
  readonly dark: boolean;
  /** The colour of the wallpaper, which dark icons take on as windows do. */
  readonly wash?: string;
}

export interface AppsPort extends Port<AppsState> {
  readonly launch: (id: string) => void;
  readonly quit: (id: string) => void;
  /** Forcefully terminates an unresponsive program (or relaunches the desktop app). */
  readonly forceQuit?: (id: string) => void;
  /** Starts a program with files, or with links to something in it. */
  readonly open?: (id: string, what: readonly string[]) => void;
  /** The programs that open all of these files. Without it, each one is let try. */
  readonly takers?: (paths: readonly string[]) => Promise<readonly string[]>;
  /** The answer to the question that is shown now. */
  readonly answer?: (yes: boolean) => void;
  /** Asks, and removes the program from the computer. */
  readonly remove?: (id: string) => void;
  /** The program that the desktop belongs to. It always runs, and nothing quits it. */
  readonly desktopApp?: string;
  /** The program that a window belongs to. */
  readonly ownerOf: (window: ClientWindowState) => string;
  /** The same icon for the same look; `undefined` while it is being made. */
  readonly icon: (id: string, look: IconLook) => ShellIcon | undefined;
  /** The menus of a program between its own and that of its windows, where it tells them. */
  readonly menus?: (id: string, windowId?: number) => readonly BarMenu[];
  /** A few letters that a program wants on its icon. */
  readonly badge?: (id: string) => string | undefined;
  /** How far a program is with something long, from 0 to 1. */
  readonly progress?: (id: string) => number | undefined;
}

export interface WindowsPort extends Compositor {
  /** The picture of a window. It shows in several places at once in the overview. */
  readonly content: (id: number) => ReactNode;
  /** How high the title is that a program without a frame draws, to move the window by. */
  readonly gripOf?: (id: number) => number;
}

export interface WifiPort extends Port<WifiState> {
  readonly enable: (on: boolean) => void;
  /** Joins a network. One that needs a password the computer does not have becomes `asking`. */
  readonly connect: (id: string) => void;
  /** What only some computers can do. */
  readonly more?: WifiMore;
}

export interface BluetoothPort extends Port<BluetoothState> {
  readonly enable: (on: boolean) => void;
  readonly connect: (id: string, on: boolean) => void;
  readonly more?: BluetoothMore;
}

export interface SoundPort extends Port<SoundState> {
  readonly setVolume: (volume: number) => void;
  readonly mute: (on: boolean) => void;
  readonly select: (output: string) => void;
  readonly selectInput?: (input: string) => void;
}

/** How full the battery was. */
export interface BatteryPoint {
  /** In milliseconds since 1970. */
  readonly at: number;
  /** 0 to 100, or null from where on it is not known, as while the computer was off. */
  readonly level: number | null;
  readonly charging: boolean;
}

export interface BatteryPort extends Port<BatteryState> {
  readonly setLowPower: (on: boolean) => void;
  /** What was measured in the last `seconds`, the oldest first. Left out where nobody notes it. */
  readonly history?: (seconds: number) => Promise<readonly BatteryPoint[]>;
}

export interface DisplayPort extends Port<DisplayState> {
  /** Colours that all of the screen goes through, or null for its own. Not every system can. */
  readonly setColors?: (colors: ColorMatrix | null) => void;
  readonly setBrightness: (brightness: number) => void;
  readonly setKeyboardBrightness?: (brightness: number) => void;
}

/** Media transport keys (`Play/Pause`, `Next`, `Previous`) routed to active system players. */
export interface MediaControlPort {
  readonly playPause: () => void;
  readonly next: () => void;
  readonly previous: () => void;
}

/** Where several displays stand. A host that has only one, or cannot move them, has no such port. */
export interface DisplaysPort extends Port<DisplaysState> {
  readonly virtual?: (device?: { id: string; name: string }) => void;
  readonly arrange: (displays: readonly Display[]) => void;
  readonly setMain: (id: string) => void;
  /** Left out where the size and the way of the picture are not for this system to choose. */
  readonly change?: (id: string, change: DisplayChange) => void;
}

export interface InputPort extends Port<readonly InputSource[]> {
  readonly configure?: (ids: readonly import('../settings/preferences.js').Layout[]) => void;
  readonly select: (source: string) => void;
}

/** A word of the shell itself, and what a press on it does. */
export interface OwnNotice {
  readonly appId: string;
  readonly appName: string;
  readonly title: string;
  readonly body: string;
  /** Persistent alert banner that stays visible until dismissed (e.g. alarms & timers). */
  readonly critical?: boolean;
  /** Optional sender handle or name used by Focus allowed-contact filtering. */
  readonly sender?: string;
  /** Enables inline Quick Reply inside the notification toast. */
  readonly quickReply?: ShellNotification['quickReply'];
  /** Invoked when the user submits an inline Quick Reply directly from the toast. */
  readonly onReply?: (text: string) => void;
  /** What else can be done with it, beside opening it. */
  readonly actions?: ShellNotification['actions'];
  /** A press on the word itself, or on one of its actions by its id. */
  readonly open: (action?: string) => void;
}

export interface NotificationsPort extends Port<readonly ShellNotification[]> {
  readonly post?: (notice: OwnNotice) => void;
  readonly open: (id: string) => void;
  readonly dismiss: (id: string) => void;
  readonly act: (id: string, action: string) => void;
  readonly reply?: (id: string, text: string) => void;
}

export type SessionEnd =
  | 'lock'
  | 'sleep'
  | 'restart'
  | 'shut-down'
  | 'log-out'
  /** The shell alone begins anew. Its programs go with it, for it is their display. */
  | 'restart-shell';

export interface SessionPort {
  /** What this computer can do. */
  readonly can: readonly SessionEnd[];
  readonly end: (how: SessionEnd) => void;
}

export interface TrashState {
  readonly count: number;
}

/** System Trash port backing the Dock Trash icon (empty/full), opening, emptying, and file drops. */
export interface TrashPort extends Port<TrashState> {
  readonly open: () => void;
  readonly empty: () => Promise<void>;
  readonly drop?: (paths: readonly string[]) => Promise<void>;
}

/** Keeps the arrangement and the wishes of the person between sessions. */
export interface StorePort {
  readonly load: () => string | null;
  readonly save: (text: string) => void;
}

/** What a computer looks like. */
export type ComputerKind = 'laptop' | 'all-in-one' | 'tower' | 'mini';

/** Hardware and OS identity displayed in About This Computer and the Yuzu menu. */
export interface SystemAboutInfo {
  readonly kind?: ComputerKind;
  /** As its maker calls it. Without one it is called by its kind. */
  readonly model?: string;
  readonly subtitle?: string;
  readonly chip: string;
  readonly memory: string;
  readonly disk: string;
  readonly serial?: string;
  readonly osVersion: string;
  readonly userName?: string;
}

/** All that the shell knows of the system. It is the same shell over real ports and over mocks. */
export interface DesktopPorts {
  readonly items?: import('../view/items/list.js').DesktopItemsPort;
  readonly about?: SystemAboutInfo;
  readonly studio?: import('../audio/studio.js').MultiVendorGroupEngine;
  readonly cast?: import('../cast/session.js').CastSessions;
  readonly mediaControl?: MediaControlPort;
  readonly windows: WindowsPort;
  readonly apps: AppsPort;
  readonly wifi: WifiPort;
  readonly bluetooth: BluetoothPort;
  readonly sound: SoundPort;
  readonly battery: BatteryPort;
  readonly display: DisplayPort;
  readonly displays?: DisplaysPort;
  readonly input: InputPort;
  readonly notifications: NotificationsPort;
  readonly session: SessionPort;
  readonly store: StorePort;
  /** Optional Trash port for the Dock's Trash tile (empty/full state, open, empty, drop). */
  readonly trash?: TrashPort;
  /** Optional unified OS file open / folder / save dialog port backed by the VFS or real disk. */
  readonly dialogs?: FileDialogsPort;
  /** Optional OS-level floating vibrancy alert / prompt dialog service. */
  readonly systemDialogs?: SystemDialogsPort;
  /** Optional OS-level context menu service rendering menus above every window. */
  readonly systemMenus?: SystemMenusPort;
  /** Optional Desktop & Notification Center Widget manager port. */
  readonly widgets?: WidgetsPort;
  /** Optional macOS-parity TCC Privacy & Permissions port (`yuzu-tccd`). */
  readonly privacy?: PrivacyPort;
  /** Optional real-time Camera / Microphone / Screen capture telemetry port. */
  readonly mediaPrivacy?: MediaPrivacyPort;
  /** Optional real-time Microphone Modes & Audio DSP port (`yuzu-audiofx`). */
  readonly audioFx?: AudioFxPort;
  /** Optional virtual Camera Effects, Edge Light & Presenter Overlay port (`yuzu-camfx`). */
  readonly cameraFx?: CameraFxPort;
  /** Optional JSON config store for Global Keyboard Shortcuts (`shortcuts.json`). */
  readonly shortcutsStore?: StorePort;
  /** Files that go to devices around and come from them. */
  readonly nearby?: import('../nearby/port.js').NearbyPort;
  /** The screen reader; without it nobody reads the screen. */
  readonly voiceover?: import('../voiceover/port.js').VoiceOverPort;
  /** Optional platform Screenshot & Screen Recording backend (Linux Wayland or Browser). */
  readonly captureBackend?: CaptureBackend;
  /** Optional persistence store for Screenshot & Recording options and last selection. */
  readonly captureStore?: StorePort;
  /** Optional persistence store for Tahoe Control Center layout and pinned Menu Bar items. */
  readonly controlsStore?: StorePort;
  /** Optional persistent Clipboard History port (`⇧⌘V`). */
  readonly clipboard?: ClipboardPort;
  /** Optional 3-layer Bidirectional Focus port backed by `yuzu-continuityd`. */
  readonly focus?: FocusPort;
  /** Optional Shared Clipboard & Continuity identity port backed by `yuzu-continuityd`. */
  readonly continuity?: ContinuityPort;
  /** Optional OS / Kernel / Driver / Firmware (`fwupd`) update port backed by `yuzu-stored`. */
  readonly softwareUpdates?: import('../programs/app-store/types.js').SoftwareUpdatePort;
  /** Optional shortcuts of the person, for the menu bar, the dock, their keys and what runs by itself. */
  readonly shortcuts?: import('./shortcuts.js').ShortcutsPort;
  /** What answers the search; where it is left out, programs and windows are found by name. */
  readonly search?: (shell: DesktopShell) => SearchPort;
}
