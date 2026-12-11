// Compiles the app and the KazumiGX engine into one executable: dist/app (dist/app.exe on Windows).
import { kgxNativeBunPlugin } from '@kgx/native/bun';

const outfile = `dist/app${process.platform === 'win32' ? '.exe' : ''}`;
const result = await Bun.build({
  entrypoints: ['src/main.tsx'],
  compile: { outfile },
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [kgxNativeBunPlugin()],
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
console.log(`Built ${outfile}`);
