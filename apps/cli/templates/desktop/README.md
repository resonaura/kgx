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
