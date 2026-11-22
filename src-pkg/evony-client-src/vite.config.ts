import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Built into the server's public/play folder; the server serves it at /play. During development (npm run dev)
// the game socket, the client SWF and the art are passed through to a running server on 8080.
const server = process.env.EVONY_SERVER || 'http://127.0.0.1:8080';
export default defineConfig({
  base: '/play/',
  plugins: [react()],
  build: {
    outDir: '../server/public/play', emptyOutDir: true, chunkSizeWarningLimit: 4000, sourcemap: false,
    // the views are loaded one by one (src/ui/views.tsx) but shipped together
    // (and the layouts, each loaded when its view is first drawn, in one file too)
    rollupOptions: { output: { manualChunks: (id: string) => (id.includes('/src/views/') ? 'views' : id.includes('/src/layouts/') ? 'layouts' : id.includes('/src/layouts-warreport/') ? 'layouts-warreport' : undefined) } },
  },
  server: {
    port: Number(process.env.VITE_PORT || 5173), strictPort: true, host: '127.0.0.1',
    // No hot reload unless asked for (VITE_HMR=1): several people work in this tree at once, and every save would
    // reload everyone's page in the middle of a check. A half-written view only logs its error.
    hmr: process.env.VITE_HMR ? { overlay: false } : false,
    proxy: {
      '/json': { target: server.replace('http', 'ws'), ws: true },
      '/EvonyClient1921.swf': server, '/images': server, '/fla': server, '/controls': server, '/config2.xml': server, '/movingText.txt': server, '/coins': server, '/logfile': server, '/WarReport.swf': server, '/battle/': server, '/battles': server,
    },
  },
});
