import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const homeserver = env.VITE_HOMESERVER_URL || 'http://127.0.0.1:8008'

  return {
    plugins: [react()],
    server: {
      port: 5173,
      host: '127.0.0.1',
      headers: {
        // Required for SharedArrayBuffer used by matrix-sdk-crypto-wasm.
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
      },
      proxy: {
        '/_matrix': {
          target: homeserver,
          changeOrigin: true,
        },
        '/_synapse': {
          target: homeserver,
          changeOrigin: true,
        },
      },
    },
    preview: {
      port: 5173,
      host: '127.0.0.1',
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
      },
    },
    optimizeDeps: {
      exclude: ['@matrix-org/matrix-sdk-crypto-wasm'],
    },
  }
})
