import {readFileSync} from 'node:fs';
import {defineConfig, loadEnv, type ProxyOptions} from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({mode}) => {
  // Server-only configuration. No API key or staff token is exposed through VITE_* or define.
  const env=loadEnv(mode,process.cwd(),'');
  const target=process.env.RECOVERY_API_ORIGIN || env.RECOVERY_API_ORIGIN || 'http://127.0.0.1:8787';
  const apiProxy:ProxyOptions={target,changeOrigin:true,timeout:180_000,proxyTimeout:180_000};
  return {plugins:[react(),{
    name:'kenney-market-palette',
    apply:'build',
    generateBundle() {
      // The GLBs resolve this relative URI themselves, outside Vite's import graph.
      this.emitFile({type:'asset', fileName:'assets/Textures/colormap.png',
        source:readFileSync(new URL('../01-mall-3d/src/assets/models/market/Textures/colormap.png',import.meta.url))});
    },
  }],server:{proxy:{'/api':apiProxy}},preview:{proxy:{'/api':apiProxy}}};
});
