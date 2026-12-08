import {defineConfig, loadEnv, type ProxyOptions} from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({mode}) => {
  // Server-only configuration. No API key or staff token is exposed through VITE_* or define.
  const env=loadEnv(mode,process.cwd(),'');
  const target=process.env.RECOVERY_API_ORIGIN || env.RECOVERY_API_ORIGIN || 'http://127.0.0.1:8787';
  const token=process.env.STAFF_TOKEN || env.STAFF_TOKEN;
  const apiProxy:ProxyOptions={target,changeOrigin:true,timeout:180_000,proxyTimeout:180_000,configure(proxy) {
    proxy.on('proxyReq',(outgoing,incoming) => {
      if (token && incoming.url?.startsWith('/api/staff/')) outgoing.setHeader('authorization',`Bearer ${token}`);
    });
  }};
  return {plugins:[react()],server:{proxy:{'/api':apiProxy}},preview:{proxy:{'/api':apiProxy}}};
});
