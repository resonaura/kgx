<!-- SPDX-License-Identifier: Apache-2.0. -->

# Quitting, single instance and launch requests

Three services of `AppHost` (K9.2d1), each with its own `Support`:

- `lifecycle`: `quit()` and `onBeforeQuit(listener)`. Every quit, whether from `quit()`, the OS
  quit command or the last window closing, runs the listeners once, awaiting each for at most the
  host's quit timeout (5 s by default), then ends the app. A failing listener is reported and does
  not keep the app open (`QuitListeners`).
- `instance`: `requestLock()` is true for the first instance; false means another instance holds
  the lock, has received this launch's arguments, and this one should quit. `onSecondLaunch`
  gives the holder the arguments and working directory of each later launch.
- `launch`: `onOpen(listener)` receives deep links (`{ kind: 'url' }`) and files
  (`{ kind: 'file', path }`). The OS delivers the request an app was started with before app code
  can subscribe, so `LaunchQueue` keeps early requests, in order, for the first listener (at most
  256), and calls it after `onOpen` returns.

## Command lines

Windows and Linux start a new process with the URL or file as an argument; macOS does the same
when started from a shell. `parseLaunchArguments` turns arguments into requests: a URL counts only
when its scheme is one the app declared (`schemes: ['notes']`), a path only when it names an
existing regular file, and flags never count, so stray arguments never become requests. A
single-letter scheme is refused: it is a Windows drive letter. With a lock held, a later launch's
arguments go to the first instance and are parsed there against the later launch's directory.

## Native engine

- Quit: the app passes `terminated` to the engine frame loop's `onTerminated`. On macOS AppKit
  would end the process on the quit command, so `@kgx/platform-desktop`'s `installQuitHook` takes
  it over (and the close of the window titled `title`) on the first `onBeforeQuit`. Without
  platform-desktop, `lifecycle` reports itself unsupported on macOS.
- Single instance: `tryAcquireProcessOwner` (an OS file lock, released by the kernel when the
  process ends) in the app's per-user state directory. The holder listens on a local socket (a
  named pipe on Windows) with a random name and writes that address into the private directory;
  a later launch reads it, sends one JSON line (validated, at most 64 KiB) and waits for `ok`. A
  holder that is still starting gets 2 seconds to open its socket. Unix sockets go in the state
  directory, or in `$XDG_RUNTIME_DIR` or the per-user temporary directory when the path would be
  too long, and are mode 0600. A random pipe name keeps other users on Windows from answering in
  the holder's place, since they cannot read the directory that names it.
- Launch: argument parsing on Windows and Linux. On macOS, the engine installs
  `Application::on_open_urls` before starting AppKit. `KazumiGXRenderer.onOpenUrls(callback)`
  buffers up to 256 URLs (32 KiB each) until the host subscribes; null detaches the handler.
  Initialize the renderer before constructing the host. The host parses file URLs and declared
  schemes through the same argument parser, queues early requests for the first app listener,
  and detaches on disposal. Callbacks already enqueued by napi cannot deliver after disposal.
  An older renderer without the method retains a typed unsupported reason. URL-scheme
  registration (`CFBundleURLTypes`) and document declarations belong to the app bundle.

## Electron

`captureElectronLaunch(app, { schemes })` runs at the top of the main process, before
`app.whenReady()`, because macOS emits `open-url` and `open-file` before `ready`. It holds every
`before-quit` until the listeners settle, uses Electron's single-instance lock and
`second-instance` event, and drops Electron's app path and Chromium's flags from a second
instance's argv (the app path is the first argument that is not a flag). Pass the result to
`createElectronMainHost({ launch })`; without it the services report what to pass.

The renderer's host joins when it is created: main forwards launch requests to it from then on,
and the renderer keeps them in its own queue until app code subscribes, so nothing sent before the
page loaded is lost. Each quit sends the renderer a `before-quit` event with an id and waits for
`lifecycle.quitReady(id)`, bounded by main's timeout; unbinding the renderer releases a waiting
quit.

## Web and mobile

Browsers cannot quit the browser, hold one instance or receive deep links, so all three are
unsupported there, each with a reason. On iOS and Android the OS decides when an app ends
(`lifecycle` unsupported), runs one instance (`requestLock()` is always true) and delivers links
through React Native's `Linking` (`modules.Linking`): the launch URL first, then later links;
`file:` URLs become files.

## Evidence and limits

Unit tests use real temporary files, real sockets and the real file lock. `check:electron` runs
Electron 44 with a deep link in its arguments and starts a real second launch: both links reach
the renderer in order, and quitting through the port waits for the renderer's listener.
`pnpm --filter @kgx/app check:native` exercises the real AppKit delegate, buffered URLs/files,
scheme filtering and disposal, alongside the menu checks. `check:native:launch` compiles a
temporary `.app` with `@kgx/native/bun`, registers a unique URL scheme and document extension,
then uses LaunchServices to open it. It verifies cold/warm URLs and files, ordered delivery to
one running process and teardown. Its app directory is visible because this machine did not
resolve handlers in `/private/var/folders`; the test unregisters and removes that one bundle,
keeping results in the printed artifact directory. No existing file association is replaced.
The Bun plugin recognizes its own resolved loader as well as npm/pnpm paths, so workspace
symlinks still embed the native addon in that executable.
NOT VERIFIED: Windows (named pipes, `LockFileEx`) and Linux desktops by hand, the macOS quit hook
in a real native window, Electron's `open-url`/`open-file` in a packaged app, and mobile devices.
