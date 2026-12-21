import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => {
  const isDevBuild = mode === 'development';

  return {
    build: {
      outDir: isDevBuild ? 'dist/dev' : 'dist/prod',
      emptyOutDir: true
    }
  };
});
