import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

function resolveBuildId() {
  const fromEnv = String(process.env.VITE_BUILD_ID || '').trim();
  if (fromEnv) return fromEnv;
  const sha = String(process.env.GITHUB_SHA || '').trim().slice(0, 12);
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  return sha ? `${stamp}-${sha}` : stamp;
}

function buildMetadataPlugin(buildId) {
  const payload = JSON.stringify({ buildId, builtAt: new Date().toISOString() }, null, 2);
  return {
    name: 'app-build-metadata',
    transformIndexHtml(html) {
      return html.replace(/__APP_BUILD_ID__/g, buildId);
    },
    configureServer(server) {
      server.middlewares.use('/version.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.end(payload);
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: payload
      });
    }
  };
}

export default defineConfig(({ mode }) => {
  const isDevBuild = mode === 'development';
  const buildId = resolveBuildId();

  return {
    plugins: [tailwindcss(), buildMetadataPlugin(buildId)],
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildId)
    },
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
