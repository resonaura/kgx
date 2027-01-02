/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Edge, Rect } from './types.js';

/** D-Bus application menu address advertised by a Wayland or X11 client window. */
export interface ClientAppMenu {
  readonly kind: 'dbusmenu' | 'gtk';
  readonly service: string;
  readonly path: string;
  readonly appPath?: string;
  readonly windowPath?: string;
}

/** How the compositor resolves client-side vs server-side decoration requests. */
export type DecorationPolicy = 'prefer-server' | 'force-server' | 'follow-client';

/** The window of another program. Places and sizes count in the points of the shell. */
export interface ClientWindowState {
  readonly id: number;
  readonly kind: 'wayland' | 'x11';
  readonly title?: string;
  /** What the program calls itself: `app_id`, or the class of an X11 window. */
  readonly appId?: string;
  readonly x: number;
  readonly y: number;
  /** Zero until the program has drawn. */
  readonly width: number;
  readonly height: number;
  /** It has the keyboard. */
  readonly focused: boolean;
  readonly minimized: boolean;
  readonly maximized: boolean;
  readonly fullscreen: boolean;
  /** The program leaves the title bar to the shell. */
  readonly wantsFrame: boolean;
  /** The sizes its program allows. The same least and most size is a window of one size. */
  readonly minWidth?: number;
  readonly minHeight?: number;
  readonly maxWidth?: number;
  readonly maxHeight?: number;
  /**
   * Where the program lets through what is behind it, from the corner of the window. It asks for
   * that by `ext-background-effect-v1` or `org_kde_kwin_blur`; with which glass is for the shell.
   */
  readonly backdrop?: readonly Rect[];
  /** What it asks to have there, where the program and the shell are ours. */
  readonly backdropLook?: 'glass' | 'vibrancy';
  /** It asks to stay in front of the others. */
  readonly above?: boolean;
  /** A piece of paper on the desktop: never a tile, and its title is only its own to press. */
  readonly note?: boolean;
  /**
   * It asks to lie in a row with the others of its program that ask in the same `turn`, at this
   * place in it.
   */
  readonly row?: { readonly turn: number; readonly at: number };
  /** The window it belongs to, for a dialog. */
  readonly parent?: number;
  /** The X11 window id (XID) for XWayland windows, used by `com.canonical.AppMenu.Registrar`. */
  readonly x11WindowId?: number;
  /** D-Bus menu target advertised via `org_kde_kwin_appmenu` or X11 window properties. */
  readonly appMenu?: ClientAppMenu;
}

/** A screen in the window of the shell, in its points. */
export interface ScreenPlace {
  readonly id: string;
  readonly frame: Rect;
}

/** Which display backend hosts the compositor (`drm` bare-metal KMS or `nested` window). */
export type CompositorBackend = 'drm' | 'nested';

/** Hardware or virtual output video mode reported by the DRM backend. */
export interface CompositorOutputMode {
  readonly width: number;
  readonly height: number;
  /** Refresh rate in millihertz (e.g. `60000` for 60 Hz). */
  readonly refreshMhz: number;
  readonly preferred: boolean;
}

/** Live physical or virtual output owned by the bare-metal DRM compositor. */
export interface CompositorOutput {
  readonly name: string;
  readonly identity: string;
  readonly make: string;
  readonly model: string;
  readonly serial: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly transform: string;
  readonly dpms: boolean;
  readonly virtual: boolean;
  readonly currentMode: CompositorOutputMode;
  readonly modes: readonly CompositorOutputMode[];
}

/** Runtime reconfiguration request for one physical or virtual DRM output. */
export interface CompositorOutputConfig {
  readonly name: string;
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: number;
  readonly refreshMhz?: number;
  readonly scale?: number;
  readonly transform?: string;
  readonly dpms?: boolean;
}

/** Live `libinput` trackpad/mouse and `xkbcommon` keyboard tuning. */
export interface CompositorInputConfig {
  readonly naturalScroll?: boolean;
  readonly tapToClick?: boolean;
  readonly tapAndDrag?: boolean;
  readonly tapDragLock?: boolean;
  readonly clickfinger?: boolean;
  readonly disableWhileTyping?: boolean;
  readonly edgeScroll?: boolean;
  readonly scrollFactor?: number;
  readonly accelSpeed?: number;
  readonly accelFlat?: boolean;
  readonly leftHanded?: boolean;
  readonly mouseNaturalScroll?: boolean;
  readonly mouseScrollFactor?: number;
  readonly mouseAccelSpeed?: number;
  readonly mouseAccelFlat?: boolean;
  readonly mouseLeftHanded?: boolean;
  readonly mouseMiddleEmulation?: boolean;
  readonly doubleClickMs?: number;
  readonly keyboardLayout?: string;
  readonly keyboardVariant?: string;
  readonly keyboardModel?: string;
  readonly keyboardOptions?: string;
  /** Which of the layouts is in use, counted from the first. */
  readonly keyboardGroup?: number;
  /** Effective modifier style (`command` for Mac, `control` for standard PC keyboards). */
  readonly keyStyle?: 'command' | 'control';
}

/** Active direct output frame-capture stream owned by the DRM compositor. */
export interface CompositorCapture {
  readonly id: string;
  readonly output: string;
  readonly socket: string;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly pixelFormat: string;
}

/** Snapshot of the latest non-concealed system clipboard entry reported by the compositor. */
export interface CompositorClipboard {
  readonly sequence: number;
  readonly kind: 'text' | 'files' | 'image';
  readonly text?: string;
  readonly files?: readonly string[];
  readonly imagePngBase64?: string;
  readonly mimeTypes?: readonly string[];
  readonly sourceApp?: string;
  /** True when the selection came from a remote Shared Clipboard peer (never re-broadcast). */
  readonly remote?: boolean;
}

/** Lazy remote clipboard offer registered with the compositor without fetching bytes yet. */
export interface RemoteClipboardOffer {
  readonly offerId: string;
  readonly peerId: string;
  readonly mimeTypes: readonly string[];
}

/** Pull-on-paste request emitted by the compositor when a local client pastes a remote offer. */
export interface RemoteClipboardPull {
  readonly type: 'clipboard-pull';
  readonly requestId: number;
  readonly offerId: string;
  readonly peerId: string;
  readonly mime: string;
}

/** Payload written by the shell into the unified Wayland/X11/DRM clipboard. */
export interface CompositorClipboardWrite {
  readonly text?: string;
  readonly files?: readonly string[];
  readonly imagePngBase64?: string;
}

export interface CompositorState {
  /** Which session backend is active (`drm` on bare metal, `nested` inside another desktop). */
  readonly backend?: CompositorBackend;
  /** For the `WAYLAND_DISPLAY` of programs, once the compositor runs. */
  readonly socket?: string;
  /** The number of the X11 display, once XWayland runs. */
  readonly display?: number;
  readonly error?: string;
  /** True when the Rust session-lock gate or `ext-session-lock-v1` is active. */
  readonly locked?: boolean;
  /** Physical and virtual DRM outputs when running on bare metal. */
  readonly outputs?: readonly CompositorOutput[];
  /** Active direct output frame capture streams. */
  readonly captures?: readonly CompositorCapture[];
  /** Latest non-concealed system clipboard snapshot across Wayland, X11, and shell. */
  readonly clipboard?: CompositorClipboard;
  /** From the back to the front. */
  readonly windows: readonly ClientWindowState[];
}

export type DesktopGesture =
  | { readonly type: 'begin' | 'end' | 'cancel' }
  | { readonly type: 'swipe'; readonly x: number; readonly y: number }
  | { readonly type: 'pinch'; readonly scale: number };

/** What a program or its own frame asks the shell to do with its window. */
export type WindowWish =
  | {
      /** The window is moved, or resized by these sides of it, with the pointer. */
      readonly type: 'hold';
      readonly window: number;
      readonly phase: 'start' | 'move' | 'end' | 'cancel';
      readonly edge: Edge | null;
      /** Where the pointer was at the start and where it is, in the points of the shell. */
      readonly from: { readonly x: number; readonly y: number };
      readonly to: { readonly x: number; readonly y: number };
      readonly alt: boolean;
      readonly meta: boolean;
    }
  | { readonly type: 'fill'; readonly window: number; readonly on: boolean }
  | {
      /** Files of a program are over the shell, or are let go there. */
      readonly type: 'files';
      /** `cancel` where they have gone on to a window. */
      readonly phase: 'move' | 'end' | 'cancel';
      readonly paths: readonly string[];
      readonly to: { readonly x: number; readonly y: number };
    };

export type ShortcutEvent =
  | { readonly type: 'pressed'; readonly shortcut: string }
  /** The person let go of the modifiers of the last shortcut. */
  | { readonly type: 'released' };

/**
 * What a shell needs of a compositor. Commands about a window that is gone do nothing: its
 * program may have closed it meanwhile.
 */
export interface Compositor {
  gestures?(listener: (gesture: DesktopGesture) => void): () => void;
  /**
   * While somebody listens, what programs ask for is left to the shell: the compositor then never
   * moves a window by itself, so that each has one place and one owner of it.
   */
  readonly wishes?: (listener: (wish: WindowWish) => void) => () => void;
  /** The same object until something changes. */
  readonly state: () => CompositorState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly place: (id: number, x: number, y: number) => void;
  /** Asks the program for a size. The state has it once the program has drawn it. */
  readonly resize: (id: number, width: number, height: number) => void;
  /** Brings a window to the front, also a minimised one, and gives it the keyboard. */
  readonly focus: (id: number) => void;
  /** The shell takes the keyboard. */
  readonly blur: (id: number) => void;
  /** Lets a window fill the whole screen, or gives it back its place. */
  readonly maximize: (id: number, on: boolean) => void;
  readonly minimize: (id: number) => void;
  readonly close: (id: number) => void;
  /**
   * Where the screens lie in the window of the shell, the main one first. Programs then know them,
   * and fill the one they are on. Without any, the window is one screen.
   */
  readonly placeScreens?: (screens: readonly ScreenPlace[]) => void;
  /** Sets how server-side vs client-side window frames are negotiated with clients. */
  readonly setDecorationPolicy?: (policy: DecorationPolicy) => void;
  /** Reconfigures a physical or virtual DRM output (mode, scale, position, transform, DPMS). */
  readonly configureOutput?: (config: CompositorOutputConfig) => void;
  /** Creates a headless virtual output (e.g. for ScreenCast extended displays). */
  readonly createVirtualOutput?: (spec: {
    readonly id?: string;
    readonly width: number;
    readonly height: number;
    readonly refreshMhz?: number;
  }) => void;
  /** Destroys a previously created virtual output by name. */
  readonly removeVirtualOutput?: (name: string) => void;
  /** Updates live `libinput` touchpad settings and `xkbcommon` keyboard layouts. */
  readonly configureInput?: (config: CompositorInputConfig) => void;
  /** Engages or releases the Rust-level session lock gate. */
  readonly lockSession?: (locked: boolean, options?: { readonly force?: boolean }) => void;
  /** Starts a direct compositor frame-capture stream for an output. */
  readonly startCapture?: (spec: {
    readonly id: string;
    readonly output: string;
    readonly fps?: number;
    /** Whether the pointer is a part of the pictures. */
    readonly pointer?: boolean;
  }) => void;
  /** Stops an active compositor frame-capture stream. */
  readonly stopCapture?: (id: string) => void;
  /** Returns the live global pointer coordinates in logical desktop points when available. */
  readonly pointerPosition?: () => readonly [number, number] | null;
  /** Writes text, file paths, and/or PNG image bytes into the unified system clipboard. */
  readonly setClipboard?: (payload: CompositorClipboardWrite) => void;
  /** Registers a lazy virtual `wl_data_offer` for a remote peer (no payload transfer yet). */
  readonly offerRemoteClipboard?: (offer: RemoteClipboardOffer) => void;
  /** Streams pulled remote clipboard bytes back into the requesting client pipe. */
  readonly resolveRemoteClipboard?: (requestId: number, bytesBase64?: string) => void;
  /** Fires whenever a client pastes from an active lazy remote clipboard offer. */
  readonly clipboardPulls?: (listener: (request: RemoteClipboardPull) => void) => () => void;
  /** Keeps keys such as `alt-tab` for the shell, also while a program has the keyboard. */
  readonly shortcuts: (
    keys: readonly string[],
    listener: (event: ShortcutEvent) => void,
  ) => () => void;
  readonly stop: () => void;
}
