import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: Number(process.env.INVENTORY_FE_PORT || 5173), strictPort: true, proxy: { '/api': { target: `http://127.0.0.1:${process.env.INVENTORY_MANAGER_PORT || 4002}`, changeOrigin: true } } },
  preview: { port: 5173 }
});
