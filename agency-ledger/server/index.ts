import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { openDatabase } from './db.ts';
import { configFromEnv, createApp } from './app.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dataFile = resolve(process.env.DATABASE_FILE || join(root, 'data', 'ledger.db'));
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';

const sql = openDatabase(dataFile);
const config = configFromEnv();
const app = createApp(sql, config);

// In production the built web app (npm run build) is served from dist/.
// During development Vite serves it and proxies /api here instead.
const dist = join(root, 'dist');
if (existsSync(join(dist, 'index.html'))) {
  app.use(
    '/assets/*',
    serveStatic({
      root: dist,
      onFound: (_path, c) => {
        c.header('Cache-Control', 'public, max-age=31536000, immutable');
      },
    }),
  );
  app.use('*', serveStatic({ root: dist }));
  // Every other GET is a client-side route: hand back the app shell. Read per
  // request (it is tiny) so a rebuild never leaves it pointing at deleted assets.
  app.get('*', (c) => c.html(readFileSync(join(dist, 'index.html'), 'utf8')));
} else {
  app.get('/', (c) =>
    c.text(`${config.appName} API is running. Run "npm run build" to serve the web app from here, or use "npm run dev".`),
  );
}

const server = serve({ fetch: app.fetch, port, hostname: host }, (info) => {
  console.log(`${config.appName} listening on http://${host === '0.0.0.0' ? 'localhost' : host}:${info.port}`);
  console.log(`Database: ${dataFile}`);
});

const shutdown = () => {
  server.close();
  sql.db.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
