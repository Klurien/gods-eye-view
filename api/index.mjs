/**
 * Vercel entry point for the original God's Eye View provider middleware.
 *
 * The project is a Vite app whose API lives in server/providers/*. Vercel
 * serves the built client from dist/ and sends /api/* here. This file mounts
 * the repository's own provider plugins on a minimal Connect-compatible
 * dispatcher; it does not replace or reimplement any layer.
 *
 * Node's /tmp is the only writable directory on Vercel, so the process chdirs
 * there before importing providers that place their disk caches under
 * process.cwd(). The bundled data directories resolve from module URLs.
 */
import fs from 'node:fs';

const CACHE_ROOT = '/tmp/gev';
fs.mkdirSync(CACHE_ROOT, { recursive: true });
process.chdir(CACHE_ROOT);

function createApp() {
  const stack = [];
  const app = (req, res) => dispatch(req, res);
  app.use = (route, fn) => {
    if (typeof route === 'function') {
      fn = route;
      route = '/';
    }
    stack.push({ route, fn });
  };

  function dispatch(req, res) {
    let index = 0;
    const next = (error) => {
      if (error) {
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
        }
        if (!res.writableEnded) res.end(JSON.stringify({ error: 'API handler error' }));
        return;
      }
      const layer = stack[index++];
      if (!layer) {
        if (!res.headersSent) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json');
        }
        if (!res.writableEnded) res.end(JSON.stringify({ error: 'Unknown API route' }));
        return;
      }
      const { route, fn } = layer;
      const original = req.url || '/';
      const pathOnly = original.split('?')[0];
      if (route !== '/' && pathOnly !== route && !pathOnly.startsWith(route + '/')) {
        return next();
      }
      req.url = route === '/' ? original : original.slice(route.length) || '/';
      const restoreAndNext = (error) => {
        req.url = original;
        next(error);
      };
      try {
        const result = fn(req, res, restoreAndNext);
        if (result && typeof result.catch === 'function') result.catch(restoreAndNext);
      } catch (error) {
        restoreAndNext(error);
      }
    };
    next();
  }

  return app;
}

/** Rebuild the original /api path when Vercel's rewrite captures it. */
function originalApiUrl(req) {
  const raw = req.url || '/';
  const url = new URL(raw, 'http://localhost');
  const captured = url.searchParams.get('__gev_path');
  if (!captured) return raw;

  url.searchParams.delete('__gev_path');
  let path = captured;
  try {
    path = decodeURIComponent(path);
  } catch {
    // Keep Vercel's capture as sent if it is not percent-encoded.
  }
  const suffix = url.searchParams.toString();
  return `/api/${path.replace(/^\/+/, '')}${suffix ? `?${suffix}` : ''}`;
}

let appPromise;

async function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      const { localProviderPlugins } = await import('../server/providers/local.js');
      const app = createApp();
      for (const plugin of localProviderPlugins({ layerCountWarmup: false })) {
        if (plugin.name === 'gev-key-setup') continue;
        const install = plugin.configurePreviewServer || plugin.configureServer;
        if (typeof install !== 'function') continue;
        try {
          install({ middlewares: app });
        } catch (error) {
          console.error('[vercel] provider install failed', plugin.name, error?.message || String(error));
        }
      }
      return app;
    })();
  }
  return appPromise;
}

export default async function handler(req, res) {
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    req.url = originalApiUrl(req);
    const app = await getApp();
    app(req, res);
  } catch (error) {
    console.error('[vercel] api handler failed', error?.stack || String(error));
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
    }
    if (!res.writableEnded) res.end(JSON.stringify({ error: 'API handler error' }));
  }
}
