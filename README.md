# The World Beyond the Waves

An interactive Three.js ocean world beneath a ringed planet: a living coastal city, a gigantic luminous whale, an underwater ecosystem, a one-minute directed film and a breach you can trigger yourself. Everything is generated in code, including the textures and the sound.

![The breach](docs/hero.jpg)

**[Read the prompt](PROMPT.md)** · **[Browse the code](src)**

| | |
| --- | --- |
| ![The city and the breach](docs/city-breach.jpg) | ![Her eye](docs/eye.jpg) |
| ![The shore](docs/shore.jpg) | ![The city from above](docs/aerial.jpg) |
| ![The drowned gardens](docs/reef.jpg) | ![The deep](docs/deep.jpg) |

## Run it

Open `dist/index.html` in a modern browser (WebGL 2). It is a single self-contained page; only the two web fonts load from outside.

## Build it

```bash
npm install
npm run build   # writes dist/index.html
```

Vercel picks up `vercel.json`, so importing the repository is enough to deploy.

## Explore

Film, director's tour, free flight, whale follow, her eye, shore, city, aerial, reef, the deep and a submersible.

| Key | Action |
| --- | --- |
| `B` | Breach |
| `C` | Next camera |
| `1`–`8` | Jump to a film shot |
| `R` / `P` | Replay / pause |
| `WASD`, `Q`, `E` | Move, sink, rise (free cameras) |
| `H` / `F` / `M` | Hide interface / fullscreen / mute |

Touch screens get drag to look and an on-screen thumb control. Detail presets are in the settings menu; add `?q=low|medium|high|ultra` to force one.

## How it works

- **The whale** is built from anatomical profiles and bent along a spine in the vertex shader. The same maths runs on the CPU, so splash droplets leave from points on the moving body.
- **The breach** and the film are pure functions of time, so they can be replayed, scrubbed or triggered from anywhere.
- **The sea** layers Gerstner swells and FFT ripple normals, with planar reflections, depth-aware refraction, a wake and foam field, and the view up through the surface from below.
- **Every surface** shares one atmosphere and water function, which keeps air and ocean continuous.
- **The city** merges thousands of architectural parts into a handful of draw calls.
- **Performance** comes from instance culling and two levels of detail.
- **Sound** is synthesised live with the Web Audio API.

## Layout

| Folder | What lives there |
| --- | --- |
| `src/core` | maths, generated textures, shared shader code |
| `src/world` | sky, ocean, terrain, city, reef, vegetation, culling |
| `src/creatures` | the whale and the rest of the ecosystem |
| `src/fx` | splash, particles, post-processing |
| `src/show` | breach choreography and cameras |
| `src/audio`, `src/ui` | generated sound and the interface |
| `build.mjs` | bundles everything into one page with esbuild |

## Status

Tested with a software renderer, including phone-sized screens. Frame rate and audio on real phones and graphics cards are not yet measured.

Built with [Three.js](https://threejs.org) (MIT).
