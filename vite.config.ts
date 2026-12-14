import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import {transform as lightningTransform} from 'lightningcss';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const ROOT_DIR = import.meta.dirname ?? path.resolve('.');

// Alvos de compatibilidade para computadores com Windows 7
// (Chrome 90–109, Edge 90–109, Firefox 91–115 ESR e Safari 14+)
const LEGACY_LIGHTNING_TARGETS = {
  chrome: 90 << 16,
  edge: 90 << 16,
  firefox: 91 << 16,
  safari: 14 << 16,
};

function downgradeCssForLegacyBrowsers(css: string, filename: string, minify: boolean): string {
  // Fallback de 100dvh -> 100vh antes de height/min-height: 100dvh para Chrome < 108
  const withVhFallback = css.replace(
    /((?:min-|max-)?height\s*:\s*)(\d+(?:\.\d+)?)dvh/gi,
    '$1$2vh;$1$2dvh',
  );

  const result = lightningTransform({
    filename,
    code: Buffer.from(withVhFallback, 'utf8'),
    targets: LEGACY_LIGHTNING_TARGETS,
    minify,
  });

  return Buffer.from(result.code).toString('utf8');
}

function sgrhLegacyCssCompat(): Plugin {
  return {
    name: 'sgrh-legacy-css-compat',
    transform(code, id) {
      const cleanId = id.split('?')[0];
      if (!cleanId.endsWith('.css')) return null;
      // Garante que estamos recebendo CSS puro (antes do vite:css-post converter para módulo JS)
      if (code.includes('__vite__updateStyle') || code.includes('export default')) return null;
      if (
        !code.includes('oklch(') &&
        !code.includes('oklab(') &&
        !code.includes('color-mix(') &&
        !code.includes('width>=') &&
        !code.includes('width >=') &&
        !code.includes('dvh')
      ) {
        return null;
      }
      try {
        return {
          code: downgradeCssForLegacyBrowsers(code, cleanId, false),
          map: null,
        };
      } catch (err) {
        console.warn(`[sgrh-legacy-css-compat] falha no dev transform de ${cleanId}:`, err);
        return null;
      }
    },
    generateBundle(_options, bundle) {
      for (const [fileName, asset] of Object.entries(bundle)) {
        if (asset.type === 'asset' && fileName.endsWith('.css')) {
          const raw =
            typeof asset.source === 'string'
              ? asset.source
              : Buffer.from(asset.source).toString('utf8');
          try {
            asset.source = downgradeCssForLegacyBrowsers(raw, fileName, true);
          } catch (err) {
            console.warn(`[sgrh-legacy-css-compat] falha ao converter ${fileName}:`, err);
          }
        }
      }
    },
  };
}

export default defineConfig(() => {
  return {
    css: {
      lightningcss: {
        targets: LEGACY_LIGHTNING_TARGETS,
      },
    },
    build: {
      target: ['chrome90', 'edge90', 'firefox91', 'safari14'],
      cssTarget: ['chrome90', 'edge90', 'firefox91', 'safari14'],
    },
    plugins: [
      react(),
      tailwindcss(),
      sgrhLegacyCssCompat(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'icon.svg'],
        manifest: {
          id: '/',
          name: 'SGRH — Prefeitura Municipal de Rio Claro/RJ',
          short_name: 'SGRH',
          description:
            'Sistema de Gerenciamento de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ.',
          lang: 'pt-BR',
          theme_color: '#1e3a8a',
          background_color: '#f8fafc',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/assets/aistudio/**'],
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: /\/assets\/aistudio\/bras_o__1__4d2f0f03\.png$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'pmrc-brasao-cache',
                expiration: {
                  maxEntries: 5,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(ROOT_DIR, 'dist');
          const srcAssets = path.resolve(ROOT_DIR, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': ROOT_DIR,
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
