# neon-racers
A 2.5D browser racing game with solo racing and real-time room support.

## Play locally

```bash
npm install
npm start
```

Open `http://localhost:8080`.

## Static GitHub Pages build

The root files are deployment-ready for GitHub Pages. Push `index.html`, `styles.css`, and `game.js` to the repository's `main` branch.

GitHub Pages does not run a WebSocket server. Multiplayer works between matching tabs on the same Pages origin using `BroadcastChannel`. For cross-device multiplayer, deploy the included Node server and set `window.NEON_RACERS_WS_URL` to its WebSocket URL before loading `game.js`.

## Controls

- `W` / `Arrow Up`: accelerate
- `S` / `Arrow Down`: brake
- `A` / `D` or arrow keys: steer
- `R`: restart
