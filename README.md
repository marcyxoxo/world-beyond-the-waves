# The World Beyond the Waves

An interactive Three.js ocean world beneath a ringed planet: a living coastal city, a gigantic luminous whale, an underwater ecosystem, a one-minute directed film and a breach you can trigger yourself. Everything is generated in code, including the sound.

![The breach](docs/hero.jpg)

## Run it

Open `dist/index.html` in a modern browser (WebGL 2). It is a single self-contained page; only the two web fonts load from outside.

## Build it

```bash
npm install
npm run build   # writes dist/index.html
```

Vercel picks up `vercel.json`, so importing the repository is enough to deploy.

## Explore

Film, director's tour, free flight, whale follow, her eye, shore, city, aerial, reef, the deep and a submersible. Press **Breach** at any time. Detail presets are in the settings menu; add `?q=low|medium|high|ultra` to force one.

## Layout

| Folder | What lives there |
| --- | --- |
| `src/core` | maths, generated textures, shared shader code |
| `src/world` | sky, ocean, terrain, city, reef, vegetation, culling |
| `src/creatures` | the whale and the rest of the ecosystem |
| `src/fx` | splash, particles, post-processing |
| `src/show` | breach choreography and cameras |
| `src/audio`, `src/ui` | generated sound and the interface |

## Status

Tested with a software renderer, including phone-sized screens. Frame rate and audio on real phones and graphics cards are not yet measured.

Built with [Three.js](https://threejs.org) (MIT).
