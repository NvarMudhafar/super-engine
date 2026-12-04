/**
 * Builds the in-browser pages: the web app plus the real server code, with the
 * few Node-only modules swapped for browser stand-ins in web/demo/.
 *
 *   npm run build:demo     → dist-demo/agency-ledger-demo.html  (sample agency)
 *   npm run build:office   → dist-office/agency-ledger.html     (one empty agency)
 */
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

process.env.VITE_DEMO = '1';

const here = import.meta.dirname;
const demo = (file: string) => resolve(here, 'web/demo', file);

const BARE: Record<string, string> = {
  'node:sqlite': demo('sqlite-shim.ts'),
  'node:fs': demo('node-shims.ts'),
  'node:path': demo('node-shims.ts'),
  '@hono/node-server/conninfo': demo('node-shims.ts'),
  'hono/cookie': demo('cookie-shim.ts'),
};
const FILES: Record<string, string> = {
  [resolve(here, 'server/auth.ts')]: demo('auth-shim.ts'),
};

function browserStandIns(): Plugin {
  return {
    name: 'demo-browser-stand-ins',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (BARE[source]) return BARE[source];
      if (!importer || !source.startsWith('.')) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      return resolved && FILES[resolved.id] ? FILES[resolved.id] : null;
    },
  };
}

export default defineConfig(({ mode }) => {
  const office = mode === 'office';
  return {
    plugins: [browserStandIns(), react()],
    define: { 'import.meta.env.VITE_EDITION': JSON.stringify(office ? 'office' : 'demo') },
    build: {
      outDir: office ? 'dist-office' : 'dist-demo',
      emptyOutDir: true,
      modulePreload: false,
      cssCodeSplit: false,
      // One self-contained page: the Folio fonts (≈170 kB) and logos go inline
      // as data: URIs instead of separate files.
      assetsInlineLimit: 200_000,
      rollupOptions: { input: resolve(here, office ? 'office.html' : 'demo.html') },
    },
  };
});
