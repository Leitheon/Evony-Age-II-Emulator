# Evony Age II private server

- `server/` - the local server, and the live client (the same code started with `--live`; `server/live/` holds the
  live client's own files: its settings, start files and the browser extension for battle report links).
- `src-pkg/evony-client-src/` - the browser client (TypeScript); its build goes to `server/public/play`.
- `roboevony-local/` - RoboEvony for Age II 1.60, patched to take an address as its Server (to log in through the
  live client). See its README-LOCAL.txt.

Branches:

- `main` - the faithful emulator: as close to live Evony as possible, live glitches included.
- `mod` - the modded game. It branches from `main` and gets every `main` release merged in; mods live here only.

Not kept in the repository: the client SWF and anything else from the game, downloaded art, recordings,
data folders, release zips.
