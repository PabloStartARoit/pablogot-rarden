import { defineConfig } from 'vite';

// Conservative build for sandboxed mini-tool containers:
// classic (non-module) script, no modulepreload polyfill (which contains fetch), relative paths.
export default defineConfig({
  base: './',
  publicDir: 'public',
  build: {
    outDir: 'dist-xhs',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    modulePreload: false,
    cssCodeSplit: false,
    rollupOptions: {
      output: {
        format: 'iife',
        entryFileNames: 'assets/game.js',
        assetFileNames: 'assets/[name][extname]',
        inlineDynamicImports: true,
      },
    },
  },
});
