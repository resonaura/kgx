import { kgxPlatform } from '@kgx/app/vite';
import { kgxIdentity } from '@kgx/identity/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// kgxIdentity reads the shared kgx.json from the workspace root; kgxPlatform resolves platform
// files (tray.web.ts beside tray.ts) here and in the shared app.
export default defineConfig({ plugins: [react(), kgxIdentity({ project: '..' }), kgxPlatform()] });
