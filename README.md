# FORMA // Solo Pro 02

An interactive 3D product experience for a fictional pair of earbuds in a translucent ruby pebble case, with a physical **titanium glide-scroller** that works like a real volume dial. Built with React, Three.js, and the Web Audio API.

## Highlights

- **Interactive logo intro**: a gyroscopic 3D FORMA sculpture you can drag, boop, and switch between modes (Gyro / Pulse / Split / Spectrum). It reacts to the music beat.
- **"Force-Build" transition**: pressing *Enter Studio* shatters the logo and reassembles it, brick by brick, into the earbuds and case, LEGO Star Wars style, with a matching snap-sound cascade.
- **Frutiger Aero pebble case**: a compound-curved, hollow, refractive polycarbonate shell (`transmission` + Beer-Lambert attenuation), with a hinged dome lid.
- **A scroller that actually works**: the glide ring drives a visible gear train (36T drive gear into an 18T optical pinion), a detent arm, a click microswitch, and a gold PCB bus. Signal pulses travel from the dial through the DSP to both earbuds' pogo pins.
- **Two-tone earbuds** with a 7-layer exploded view (tip, nozzle, tweeter, woofer, PCB, battery, shell).
- **Live Web Audio lab**: synthesised tracks, ANC simulation against ambient noise, 5-band EQ, ultra bass, and 360° spatial panning.
- **Configurator**: finishes (Crimson, Graphite, Frost, Cobalt), ear-tip size, lanyard, live laser-engraving on the lid, and a bag drawer.
- Editorial UI: hairlines, corner ticks, and chamfered plates instead of rounded SaaS cards.

## Tech stack

React 18 · TypeScript · Vite · Three.js · Framer Motion · Tailwind CSS · Web Audio API

## Getting started

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # type-check + production build
npm run preview  # serve the production build
```

## Controls

| Action | Result |
| --- | --- |
| Drag the 3D scene | Orbit |
| Drag / scroll on the glide ring | Change volume |
| Click the glide ring | Play / pause (rebindable) |
| Double-click / hold the ring | Next track / cycle ANC (rebindable) |
| Click the lid | Open / close |
| Click a bud's plate | Play synth |
| Disassembly slider | 7-layer exploded view |

## Project structure

```
src/
  App.tsx                       # page layout, state, stage handling
  audio/SoundEngine.ts          # Web Audio synth, ANC, EQ, telemetry
  three/buildCmfHardware.ts     # case, scroller, internals, earbuds
  three/proceduralTextures.ts   # procedural metal, PCB, decals
  components/
    IntroLogoSplash3D.tsx       # logo sculpture + Force-Build transition
    EarbudsScene3D.tsx          # studio 3D scene
    Editorial.tsx               # shared UI primitives
    ...                         # sections, navbar, cart drawer
```

## Notes

This is a design and engineering concept; no real product or checkout exists.
