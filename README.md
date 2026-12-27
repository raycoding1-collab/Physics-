# Ocean

A 3D ocean in the browser: water, weather, a boat, and things to throw into the sea. Written from scratch in TypeScript and raw WebGL2, with no engine and no runtime dependencies.

Drag the **Storm** slider to go from a calm sunset to a violent storm. Click or tap to throw something.

## Run it

You need Node.js 22 or newer and a browser with WebGL2 (any current Chrome, Edge, Firefox or Safari).

```sh
npm install
npm run dev
```

Open the address it prints. To try it on a phone in the same network, run `npm run dev -- --host` and open the "Network" address on the phone.

## Controls

| | Mouse and keyboard | Touch |
|---|---|---|
| Throw | Click | Tap |
| Look around | Drag | Drag |
| Zoom | Scroll | Pinch |
| Move | Right-drag or Shift-drag, or W A S D | Two fingers |
| Fly camera | W A S D, E up, Q down, Shift faster | Drag to look, pinch to fly |

The panel sets the storm, the time of day (or lets it run), the object to throw, the camera and the quality.

**Quality** is on Auto. It measures frame times and changes resolution first, then detail, aiming for 60 fps on a computer and 30 fps on a phone. The counter at the top left shows the frame rate, the slowest recent frame, the resolution and the current level.

Settings can also go in the address, for example `?storm=0.8&hour=21&quality=medium`.

## Deploy it

```sh
npm run build
```

This writes a static site to `dist/`. Copy that folder to any static host: GitHub Pages, Netlify, Cloudflare Pages, S3 or your own web server. Paths are relative, so it also works from a subfolder. It has to be served over HTTP, so opening `index.html` straight from disk does not work. `npm run preview` serves the build locally.

## Tests

```sh
npm test              # everything
npm run test:unit     # physics, waves, weather, quality logic; no browser, about 15 s
npm run test:browser  # needs Chromium: npx playwright install chromium
npm run typecheck
```

The main ones:

- a crate at half the density of water floats about half submerged
- a stack of 5 boxes stands for 10 seconds
- the physics and the real shader code give the same wave height at 8,000 points
- 10 simulated minutes of storm with thrown objects give no NaN and no runaway speeds
- no weather value, wave or picture jumps while the storm slider moves
- every control works, on a desktop and a phone-sized screen, with a clean console

Automated browsers usually draw without a graphics card, so their frame rate says nothing. Judge it on a real device with the on-screen counter.

`npm run shots -- shots calm:storm=0 storm:storm=1` saves screenshots.

## How it is built

- `src/sim` is the world: waves, weather, daylight, terrain, rigid bodies and buoyancy. It never touches the browser, and `tsconfig.sim.json` enforces that. It runs in fixed steps of 1/120 s.
- `src/render` draws it: sky and clouds, ocean, objects, rain, lightning, foam and splashes.
- `src/app` has the camera, input, panel, frame counter and automatic quality.

The 24 waves are defined once, in `src/sim/waves.ts`. The shader receives the same numbers the physics uses, so objects sit on the surface you see. One storm number, eased over time, drives wind, waves, clouds, rain, fog, light and lightning.

## Limits

- The camera stays above the water.
- The boat is moored and cannot be steered.
- At most 60 thrown objects exist at once; the oldest one goes first.
- There is no sound.
