import { kgxIdentity } from '@kgx/identity/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// kgxIdentity gives the page its title, icons and web manifest from kgx.json.
export default defineConfig({ plugins: [react(), kgxIdentity()] });
