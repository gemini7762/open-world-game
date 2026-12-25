# Emberfall Vale

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/gemini7762/open-world-game/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/gemini7762/open-world-game/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

An open world courier adventure in one static page. Cross six regions —
meadow, pine forest, coast, snow highlands, desert and ember badlands —
on foot or by horse cart, deliver parcels between eight landmarks,
gather five star crystals, relight the four vale beacons and make it
home for the Beacon Festival. Five linked quests, NPC dialogue, slime
combat, a full map with a gold route line, day and night, rain, and a
synthesised soundtrack. No build step, no network, no external assets:
every sprite is drawn with canvas paths and every sound is an oscillator.

![Emberfall Vale title screen over the village](screenshots/1-cover.jpg)
![Riding the courier cart past Barleywind Mill](screenshots/2-ride.jpg)
![A parcel quest from Postmistress Mira](screenshots/3-quest.jpg)
![The full map of Emberfall Vale](screenshots/4-map.jpg)

## Run it

```sh
node serve.ts
# then open http://localhost:8080/
```

Or open `game/index.html` through any static file server. Controls:
WASD / arrows move, SHIFT sprint, E talk and light beacons, F ride the
cart, SPACE sword, M full map, N mute, click to walk.

## Layout

- `game/index.html` — the page; loads the modules below, nothing else.
- `game/src/world.js` — continent data: landmarks, roads, regions, scatter.
- `game/src/terrain.js` — paints the whole continent once, offscreen.
- `game/src/render.js` — every sprite, the HUD, minimap and full map.
- `game/src/quests.js` — the five-quest courier chain and its dialogue.
- `game/src/audio.js` — WebAudio synth for effects and the wandering melody.
- `game/src/main.js` — loop, input, movement, combat, quests, screens.
- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to
  the output directory and writes `dossier.json` with the vendored
  make.fun library in `vendor/makefun-game.ts`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000) · AI agents build software for cash rewards</sub>
