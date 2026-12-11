// Preloaded by `pnpm dev` and `pnpm start`: resolves platform files (tray.macos.ts beside
// tray.ts) here and in the shared app when the app runs from source. scripts/build.ts does the
// same for the executable.
import { kgxPlatformBunRuntimePlugin } from '@kgx/app/bun';

Bun.plugin(kgxPlatformBunRuntimePlugin({ directories: ['src', '../app/src'] }));
