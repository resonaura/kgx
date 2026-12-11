// Preloaded by `pnpm dev` and `pnpm start`: resolves platform files (tray.macos.ts beside
// tray.ts) when the app runs from source. scripts/build.ts does the same for the executable.
import { kgxPlatformBunRuntimePlugin } from '@kgx/app/bun';

Bun.plugin(kgxPlatformBunRuntimePlugin());
