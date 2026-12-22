import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const isDevBuild = mode === 'development';

  return {
    plugins: [tailwindcss()],
    build: {
      outDir: isDevBuild ? 'dist/dev' : 'dist/prod',
      emptyOutDir: true,
      target: 'es2020',
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/@firebase/auth') || id.includes('node_modules/firebase/auth')) {
              return 'vendor-auth';
            }
            if (id.includes('node_modules/@firebase/firestore') || id.includes('node_modules/firebase/firestore')) {
              return 'vendor-data';
            }
            if (id.includes('node_modules/@firebase') || id.includes('node_modules/firebase')) {
              return 'vendor-core';
            }
          }
        }
      }
    }
  };
});
