import { defineConfig } from 'vite-plus';

export default defineConfig({
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    lib: {
      entry: 'src/client/index.js',
      formats: ['iife'],
      name: '__dshElectronicSchematic',
      fileName: () => 'client.js',
    },
    rollupOptions: {
      // React and the DSH client packages come from the page module table.
      external: ['react', 'react-dom', 'react/jsx-runtime'],
    },
  },
  fmt: {
    ignorePatterns: ['node_modules/**', 'dist/**', 'spec/**'],
    singleQuote: true,
  },
  lint: {
    ignorePatterns: ['node_modules/**', 'dist/**', 'spec/**'],
  },
  staged: {
    '*.{js,cjs,mjs,json,md,ts,yml,yaml}': 'vp check --fix',
  },
});
