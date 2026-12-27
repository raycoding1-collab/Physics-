# Plan: 3D ocean world

TypeScript and raw WebGL2. Vite to build, Vitest for physics tests, Playwright for browser tests and screenshots. No runtime dependencies.

## Structure

```
src/sim/      waves, terrain, weather, rigid bodies, buoyancy. No DOM, no WebGL.
src/render/   WebGL2 wrapper, ocean, sky, clouds, rain, foam, objects, post, shaders
src/app/      main loop, camera, input, panel, quality scaling
tests/        unit (Node) and browser (Playwright)
```

`src/sim` gets its own TypeScript config without browser types, so the build fails if physics ever touches rendering.

## Decisions that matter

**Waves**
- One fixed set of about 24 Gerstner waves. The slider changes only their amplitudes, never wavelength, direction or speed. Changing those mid-run makes the sea jump.
- The CPU tracks each wave's phase and sends the same numbers to the shader and the physics.
- Gerstner waves also move water sideways, so physics solves for the surface point above each (x, z) instead of reading the formula directly. Total steepness is capped so that always converges and crests never loop.
- Waves shrink in shallow water using one island height map, shared by shader and physics.
- Water is drawn at the same interpolated time as the objects, so nothing hovers or lags.
- Quality levels change mesh density and pixels, never the waves.

**Rendering**
- The scene is drawn first to HDR colour and depth. The water pass then uses both for refraction, depth colour and shoreline foam.
- Reflections use the sky and clouds, plus screen-space reflections for the island and objects on higher quality.
- Crest foam appears where the waves bunch up. Objects and splashes stamp foam into a map that fades over time.
- Clouds are ray-marched at low resolution and accumulated over several frames. They are the biggest GPU cost.

**Weather**
- The slider sets a target. One smoothed weather state follows it and drives wind, waves, clouds, rain, fog, light, wetness and lightning.
- Anything that moves with the wind adds up distance over time, so a change in wind never makes clouds or rain skip.
- Lightning is kept below 3 flashes per second, and softer if the device asks for reduced motion.

**Physics**
- Fixed 120 Hz step. Box and sphere contacts, friction, and an iterative solver that reuses the last step's result for stable stacks.
- Buoyancy at 8 to 27 points per object. Drag is relative to the moving water, and wind pushes only the part above it.
- The boat is a box collider with hull-shaped float points and a low centre of mass, so it rights itself.

## Steps

Each step ends with tests, screenshots at calm, medium and storm, fixes, and a commit.

| # | Step | Working at the end |
|---|---|---|
| 1 | Renderer and camera | Island, orbit and fly camera, touch, fps counter |
| 2 | Water | Waves, refraction, depth colour, foam, first version of the storm slider |
| 3 | Sky and light | Day and night, sunset, sun glitter, shadows, volumetric clouds |
| 4 | Physics | Click to throw crates and balls that collide and stack on the island |
| 5 | Buoyancy | Floating boat, bobbing crates, splashes, object foam |
| 6 | Weather | Full storm: rain, ripples, wet surfaces, fog, lightning |
| 7 | Polish | Automatic quality, phone layout, README, final checks |

## Tests

| Requirement | How it is checked |
|---|---|
| Half-density crate floats half submerged | Submerged volume settles at 50% ± 5%. Volume, not height, because a real cube at this density floats tilted |
| 5-box stack stands for 10 s | Sleeping disabled, so the solver has to hold it. Limits on drift and tilt |
| Physics matches shader | The real shader code runs in WebGL2 and its output is compared with the physics at thousands of points, within 1 cm |
| 10 minutes of storm | Boat and mixed objects. No NaN, and speeds stay under a set limit |
| Slider has no jumps | Sweep 0 to 1 and back. Every weather value and the wave surface must change by small steps |
| No console errors | Browser test loads the page, moves every control and throws objects |

## What I need from you

The browser here has no GPU, so it can check correctness and looks but not speed. I will ask you to read the fps counter on your laptop and phone after steps 3, 6 and 7.

## Choices to confirm

1. The boat is loosely moored near the island so it stays in view. You can't drive it.
2. The camera stays above the water. There is no underwater view.
3. There is no sound.
4. At most 60 thrown objects. The oldest disappears first.
5. Storm waves average about 6 m, with bigger ones now and then. Calm is about 0.3 m.
