# __KGX_TITLE__

A cross-platform KazumiGX workspace: one shared UI in `app/src/app.tsx`, rendered on the web
(`web/`), as a native desktop app (`desktop/`), and on iOS and Android (`mobile/`), sharing one
`kgx.json` app identity and icon set at the root.

## Run

```bash
pnpm install
pnpm dev:web       # Vite + DOM renderer
pnpm dev:desktop   # Native KazumiGX engine (needs Bun 1.4+)
pnpm dev:mobile    # Expo + React Native renderer
```

## Build

```bash
pnpm build         # builds web, desktop and mobile
pnpm typecheck     # typechecks app and every target
```

## Platform-specific code

Put it beside the shared file: `app/src/tray.macos.ts` or `tray.web.ts` next to `tray.ts`, and
import `./tray` as usual. Each target's bundler picks its own file (Bun on desktop, Vite on the web,
Metro on mobile); `platform.os` and `platform.has()` from `@kgx/app` answer the same at runtime.
`kgx check --dir app` verifies that every platform file still matches its base file.
