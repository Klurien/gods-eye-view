# Vercel deployment

Production: <https://gods-eye-view-lac-five.vercel.app>

This fork adds a small Vercel adapter around the project's own provider
middleware. The application source is unchanged.

## What the adapter does

- `api/index.mjs` mounts `server/providers/local.js` on a minimal
  Connect-compatible dispatcher.
- Vercel rewrites `/api/*` to that function.
- Function caches are written under `/tmp/gev`, the only writable path on
  Vercel.
- `includeFiles` in `vercel.json` bundles the GFS decoder WASM and the CCTV
  catalog JSON files that Vercel's import tracing does not discover.
- `.vercelignore` keeps local env files, caches, logs, and media out of the
  upload.

## Deploy

```bash
cd gods-eye-view
vercel link --project gods-eye-view --scope kluriens-projects
vercel deploy --prod --yes
```

The repository is configured for the Vite framework, `npm ci`, `npm run
build`, and the `dist` output directory.

The Vercel project is connected to `Klurien/gods-eye-view`; pushes to `main`
trigger a production deployment through the same `vercel.json` settings.

## Keyless configuration

```text
OPENSKY_AUTH_MODE=anon
CCTV_MAX_SOURCES=3500
NODE_OPTIONS=--dns-result-order=ipv4first
```

No API keys or paid services are required.

## Vercel platform limits

- Vercel caps a function response at 4.5 MB. `CCTV_MAX_SOURCES=3500` keeps
  `/api/cctv/sources` below that limit while preserving a worldwide sample.
  Raising it may be possible but risks a 413 error.
- Vercel functions do not support the long-lived WebSocket used by the
  optional AIS vessel feed, and that feed also needs an AISStream key, so it
  stays off.
- OpenSky's global `/states/all` endpoint times out from Vercel function
  egress in this deployment. The original 250 nm `adsb.lol` regional fallback
  serves real flights around the requested viewport. A free OpenSky OAuth
  account may restore the global snapshot if that egress path becomes
  reachable.
- The public CCTV catalog is cached per warm function instance. The first
  request can take ~35 s while the provider refreshes its sources; later
  requests are fast.

## Verified layers

Satellite imagery, terrain, satellites, military aircraft, regional civil
flights, earthquakes, cyclones, weather imagery, wind (GFS), CCTV cameras,
transit, rail, radio, launches, and the remaining keyless `/api/*` providers
are served by the original middleware.
