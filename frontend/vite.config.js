import { readFileSync } from 'node:fs';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  // Cada bar es un proyecto de Vercel con VITE_BAR = su carpeta en bares/ (logo, íconos y bar.json)
  const carpeta = `bares/${loadEnv(mode, process.cwd()).VITE_BAR || 'urumita'}`;
  const bar = JSON.parse(readFileSync(`${carpeta}/bar.json`, 'utf8'));

  return {
    plugins: [
      react(),
      { name: 'datos-del-bar', transformIndexHtml: (html) => html.replaceAll('%NOMBRE_BAR%', bar.nombre).replaceAll('%LEMA_BAR%', bar.lema) },
    ],
    publicDir: carpeta,
    define: { __BAR__: JSON.stringify(bar) },
    server: {
      host: true, // permite abrir la app desde celulares en la misma red Wi-Fi
      port: 5173,
      proxy: {
        '/api': 'http://localhost:4000',
        '/socket.io': { target: 'http://localhost:4000', ws: true },
      },
    },
  };
});
