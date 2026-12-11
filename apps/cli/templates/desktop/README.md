# __KGX_TITLE__

A KazumiGX desktop app: React drawn by the native KazumiGX engine in its own window, themed
with Mizu. Needs [Bun](https://bun.sh) 1.4 or later.

```sh
pnpm install
pnpm dev        # open the window; edits reload in place
pnpm build      # typecheck and compile one executable into dist/
```

The UI lives in `src/app.tsx`; `src/main.tsx` opens the window. KGX packages come from the
KazumiGX registry (see `.npmrc`).

Platform-specific code goes beside the shared file (`src/tray.macos.ts` next to `src/tray.ts`); the
dev preload and the build pick the file for the running OS, and `kgx check` verifies it still
matches its base file.
