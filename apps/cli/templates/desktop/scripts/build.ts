// Compiles the app and the KazumiGX engine into one executable, with the name, version, creator
// and icons from kgx.json: dist/<Name>.app on macOS, dist/<name>.exe on Windows, and dist/bin
// plus dist/share (launcher, icons, file types) on Linux.
import { platformConditions } from '@kgx/app';
import { hostTarget, kgxPlatformBunPlugin } from '@kgx/app/bun';
import { prepareDesktop } from '@kgx/identity';
import { kgxNativeBunPlugin } from '@kgx/native/bun';

const app = await prepareDesktop();
for (const warning of app.warnings) console.warn(warning);
// Platform files (tray.macos.ts beside tray.ts) and per-platform package exports for this OS.
const target = hostTarget();
const result = await Bun.build({
  entrypoints: ['src/main.tsx'],
  compile: { outfile: app.executable, ...(app.windows ? { windows: app.windows } : {}) },
  define: { 'process.env.NODE_ENV': '"production"' },
  conditions: [...platformConditions(target)],
  plugins: [kgxPlatformBunPlugin(target), kgxNativeBunPlugin()],
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
console.log(`Built ${app.identity.name} ${app.identity.version} at ${app.executable}`);
