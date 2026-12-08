import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
declare const __dirname: string; // injected by Vite when it loads this config
// Dev-only harness: `npx vite --config 01-mall-3d/src/interiors/floor-2/preview/vite.config.ts` from the repo root.
export default defineConfig({ root: __dirname, plugins: [react()], server: { port: 5199, fs: { allow: ['../../../../..'] } } });
