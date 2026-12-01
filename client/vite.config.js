import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // 127.0.0.1, not localhost: the API listens on IPv4 loopback only, and "localhost" can resolve to IPv6 first.
  server: { port: 5173, strictPort: true, proxy: { '/api': 'http://127.0.0.1:4000' } },
  test: { environment: 'jsdom', globals: true }, // globals lets Testing Library auto-clean between tests
});
