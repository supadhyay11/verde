// Dev-only: renders real screens with sample data (no Firebase) so they can be
// screenshotted. Run: npx vite --config vite.harness.config.ts
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const h = (f: string) => path.resolve(import.meta.dirname, 'dev-harness', f)
export default defineConfig({
  root: '.',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: '@/lib/jobs-store', replacement: h('mock-store.tsx') },
      { find: '@/lib/auth-context', replacement: h('mock-auth.tsx') },
      { find: '@/lib/firebase-jobs-store', replacement: h('mock-store.tsx') },
      { find: '@/lib/firebase-auth-context', replacement: h('mock-auth.tsx') },
      { find: /^firebase\/functions$/, replacement: h('mock-functions.ts') },
      { find: /^firebase\/firestore$/, replacement: h('mock-firestore.ts') },
      { find: '@', replacement: path.resolve(import.meta.dirname, 'src') },
    ],
  },
  define: {
    'import.meta.env.VITE_FIREBASE_API_KEY': '"x"',
    'import.meta.env.VITE_FIREBASE_PROJECT_ID': '"demo"',
    'import.meta.env.VITE_FIREBASE_APP_ID': '"1:1:web:1"',
  },
  server: { port: 5199, host: '127.0.0.1', fs: { allow: ['..'] } },
})
