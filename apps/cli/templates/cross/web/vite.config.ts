import { kgxIdentity } from '@kgx/identity/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// kgxIdentity reads the shared kgx.json from the workspace root.
export default defineConfig({ plugins: [react(), kgxIdentity({ project: '..' })] });
