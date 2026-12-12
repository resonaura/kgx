<!-- SPDX-License-Identifier: Apache-2.0. -->

# Android host verification

This probe executes the public mobile adapter and shared conformance suite under Hermes, with
the installed Expo modules. It uses real clipboard, keystore, document-provider and notification
APIs. Run it only in a disposable emulator: the suite changes clipboard text and creates secrets,
files and notifications. No owner AVD or userdata needs to be selected or copied.

From the repository root, build `@kgx/app` and start a private control server and Metro:

```sh
pnpm --filter @kgx/identity build
pnpm --filter @kgx/app build
probe_root=$(mktemp -d "${TMPDIR:-/tmp}/kgx-android-native-XXXXXX")
node packages/hosts/app/verify/android/run.ts "$probe_root"
```

Keep that command running. Its artifact directory contains `control.json` (private credentials;
do not publish it), the generated Expo project, and `results.json`. The control client queues a
job immediately; `state` reads completed results and events. An `ok: true` suite result still
requires an empty `value.failed` array. Interactive jobs remain pending until the OS picker closes.
The generated app uses the supplied KazumiGX PNG through `@kgx/identity`'s default icon.

Use `avd.ts <probe_root> <installed-arm64-system-image-directory>` to create a fresh AVD. Set
`ANDROID_AVD_HOME` to the printed directory **only for the child emulator process**. Launch
`kgx-mobile` with `-no-window -no-audio -no-boot-anim -no-snapshot -port 5580`, using a free port.
Wait for `adb -s emulator-5580 shell getprop sys.boot_completed` to return `1`. The tested image
was Android API 30, Google APIs, arm64. Other images and iOS have not been verified here.

Build an app containing the actual SDK modules. Use JDK 17 through a child process's `JAVA_HOME`
and an SDK directory under `<probe_root>/sdk` through `ANDROID_HOME`. The SDK can reuse installed
platforms and NDKs through individual symlinks and previously accepted license files; keep its
`build-tools`, `platforms` and `ndk` parent directories private so Gradle installs missing versions
there. Do not point the build at the owner's SDK. No global JDK or SDK setting needs changing.

```sh
node packages/hosts/app/verify/android/native.ts "$probe_root"
```

The helper runs Expo prebuild without installing/updating JS dependencies, then a low-priority
arm64 debug Gradle build with two workers and a private Gradle cache. Install the printed APK with
`adb -s emulator-5580 install <apk>`. Read `metroPort` and the port in `url` from `control.json`
without printing its token; reverse both with `adb -s emulator-5580 reverse tcp:<port> tcp:<port>`.
Start `dev.kgx.nativeprobe/.MainActivity`, then wait for a new `ready` event in `state`:

```sh
node packages/hosts/app/verify/android/control.ts "$probe_root" state
node packages/hosts/app/verify/android/control.ts "$probe_root" suite
```

Exercise these observable effects and inspect each result:

- `clipboard-empty`: `empty: true`, `kind: empty`. An absent-text precondition must be established
  separately; the emulator may initialize its clipboard with text. Preserve the host clipboard.
- `persist-write`, force-stop/relaunch the app, `persist-read` (`matches: true`), `persist-delete`
  (`deleted: true`, `missing: true`). Wait for the new `ready` before reading.
- `open`: seed a task-owned file containing bytes `00 ff 2a 00` in Downloads with `adb push`,
  select it in DocumentsUI, and compare the returned display name and every byte. Back cancels
  to `null`. A controller timeout does not cancel the native picker.
- `save`: choose a fresh task folder, grant provider access, then read `saved.bin` through adb and
  compare every byte. Reusing the destination must reject an existing name without overwriting it.
- `appearance`: change `adb ... shell cmd uimode night yes/no`; inspect both the read and the
  `appearance` event. Restore the emulator's setting afterwards.
- `notify`: wait for `delivered`, inspect `presented`, open the Android notification drawer and
  press **Open probe**. Require `response: {tag: tap, actionId: open}`. `dismiss` removes an
  already presented notice; check `presented` again.
- Start `save`, call `dispose` while its picker is open, then choose a fresh folder. The save must
  reject as disposed and the folder stay empty. `after-dispose` must report `rejected: true`.
  Pressing an existing notification action and changing appearance after disposal must emit no
  new host events. This probe removes its own SDK delivery observer too.

Keep Expo Go and the standalone app from consuming the same queue: force-stop the other package
before launching one. Expo Go 58.0.6 on API 30 failed channel creation with a native null-pointer
exception and rejected reading a DocumentPicker cache copy. Both operations passed in the standalone
APK built with the pinned SDK modules. Preserve those failures separately; Go is not equivalent
evidence for the standalone runtime.

The standalone run also exposed a fast-dismiss boundary: the shared suite's immediate dismiss
can complete before the app-owned foreground handler presents the notice, leaving it in the tray.
The suite verifies API calls, not this OS effect. No timer, ignored error or disabled assertion
works around this. Android verification remains partial until that race is resolved; iOS and
physical-device permission prompts remain unverified.

Stop the runner with SIGINT/SIGTERM (it stops its Metro process group), then stop only the task
emulator with `adb -s emulator-5580 emu kill`. Remove only this run's reverse mappings. Keep
results/logs/screenshots for review; do not publish control credentials or keystore data.
