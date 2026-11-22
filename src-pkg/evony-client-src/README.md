# Evony client (JavaScript)

The new client for the Evony local server: a rewrite of `EvonyClient1921.swf` that runs in any current browser.
React draws the windows, PixiJS (WebGL) the town, fields and world map. The art, fonts, skins and game texts are
read at run time from the player's own `EvonyClient1921.swf` and the server's art cache; the window layouts
(`src/layouts`) and the views' code were ported from the original client. `PORTING.md` explains how a view works.

The server serves the built client at `/play` from its `public/play` folder.

## Building

Keep this folder next to the server folder (`evony-local-server`, or set `EVONY_SERVER_DIR`). Needs Node.js 18+.

```
npm install
npm run build        # type-checks, then writes the client into ../server/public/play
```

## Working on it

```
EVONY_SERVER=http://127.0.0.1:8080 npm run dev     # the client at http://127.0.0.1:5173/play/ against a running server
```

Dev tools (`tools/`): `serve.cjs` runs a server on a scratch data folder, `smoke.cjs` logs in and opens every window
and building printing any errors, `perf10.cjs` makes a lord with ten busy cities and `perf.cjs` measures the
client's work for it (Chrome's own counters, per second).
