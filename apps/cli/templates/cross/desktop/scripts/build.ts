// Compiles the app and the KazumiGX engine into one executable, using kgx.json at the workspace root.
import { resolve } from 'node:path';
import { prepareDesktop } from '@kgx/identity';
import { kgxNativeBunPlugin } from '@kgx/native/bun';

const app = await prepareDesktop({ project: '..', outDir: resolve('dist') });
for (const warning of app.warnings) console.warn(warning);
const result = await Bun.build({
  entrypoints: ['src/main.tsx'],
  compile: { outfile: app.executable, ...(app.windows ? { windows: app.windows } : {}) },
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [kgxNativeBunPlugin()],
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
console.log(`Built ${app.identity.name} ${app.identity.version} at ${app.executable}`);
