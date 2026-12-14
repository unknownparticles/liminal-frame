import { defineConfig } from 'vite'
export default defineConfig(({mode}) => ({
  base: mode === 'pages' ? './' : '/',
  build: {
    ...(mode === 'pages' && {outDir: 'docs', emptyOutDir: false}),
    rollupOptions: {input: ['index.html','hotel.html']}
  }
}))
