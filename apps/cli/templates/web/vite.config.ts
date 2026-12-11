import { kgxPlatform } from '@kgx/app/vite';
import { kgxIdentity } from '@kgx/identity/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// kgxIdentity gives the page its title, icons and web manifest from kgx.json; kgxPlatform resolves
// platform files (tray.web.ts beside tray.ts).
export default defineConfig({ plugins: [react(), kgxIdentity(), kgxPlatform()] });
