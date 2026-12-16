# Cube Flip Classic

This document covers the musical sandbox at `/classic/`. See the [README](../README.md) for the main stacking game.

A calm, endless, isometric 3D puzzle instrument. The player rolls cubes and topples stacks across a growing grid, building colored towers while every position acts as a note in a selected musical scale (default D Lydian).

## Confirmed gameplay rules

- There are six cube colors. Cubes are solid-colored; the earlier six-different-faces concept was superseded.
- The board begins as a random 4×4 layout with three empty cells, then expands indefinitely. A one-cell visual border is generated around occupied territory.
- A successful move adds one random-colored cube at a random empty orthogonal frontier cell. Blocked moves do not count and do not spawn a cube.
- Single cubes roll one orthogonal cell into empty space. Rolling toward an occupied cell is blocked.
- Selecting a stack of height greater than one topples it in the swipe direction instead of rolling it as one object.
- A monochrome stack may topple as a whole. In a mixed stack, only the contiguous same-color band at the top is eligible to topple: same colors stick together.
- Falling layers spread into consecutive cells: the lowest falling layer lands nearest the source and higher layers land progressively farther away.
- A falling layer may land on an existing cube/stack and is added to its top. This can create mixed stacks. Landing on the same color directly extends its contiguous band.
- Terrain height is checked before a topple. The game chooses the largest top portion that can physically clear every destination at its hinge height. If the whole eligible band cannot clear the terrain, the band splits: the reachable top portion falls and the rest remains at the source. If no layer can clear it, the move is blocked.
- A match absorbs matching exposed bands into one vertical stack. Absorbed cubes animate upward one after another.
- A monochrome stack of eight or more unit cubes promotes into one 2 × 2 × 2 cube. Exactly eight layers form the promoted cube; overflow layers and cubes occupying its new footprint are relocated to deterministic nearby free cells rather than removed.
- A 2 × 2 × 2 cube rolls two cells at a time. When same-color, same-size large cubes touch, they merge into one vertical large-cube stack; large and unit cubes never merge.
- Score is `100 × absorbed layers`; the anchor cube/layers already at the destination are not scored.

## Matching rules and edge cases

- Adjacency is orthogonal only; diagonals never match.
- A move matches every cube in the connected same-color component, not only the nearest neighbor.
- Matching uses each stack's exposed top-color band, not merely its top cube. A band is the contiguous run of one color from the top downward.
- Two adjacent bands match only when their absolute vertical intervals overlap: `max(startA, startB) < min(heightA, heightB)`.
- Consequently, a ground-level blue `[0,1)` does **not** match a blue resting on yellow `[1,2)`. A ground blue **does** match a neighboring two-high blue band `[0,2)`, because they share level 0. Support height/color matters only through this physical overlap rule.
- Matching works on cubes resting on other cubes—the tops of stacks effectively form additional board surfaces—but the bands must still share a physical level.
- A roll-created match anchors and builds at the cube that rolled.
- A spawn-created match anchors and builds at the newly appeared cube.
- A topple-created match anchors at the topmost/farthest participating fallen layer.
- Fresh fallen pieces do not validate a match solely against other pieces from the same topple or the retained source. This prevents a same-colored stack from immediately reassembling/rearranging after it spreads.
- A fallen band can match an external adjacent same-color band at an overlapping level. It can also participate when it lands on an existing same-color band.
- A move involving one color must not trigger an unrelated nearby color merely because that unrelated pair already exists.
- Completed merges queue a scoped cascade check around only the anchor and cells whose bands were removed/exposed. This allows a newly exposed purple band, for example, to match a neighboring purple tower on the next cascade without globally resolving unrelated matches.
- Cascade generations wait for the current stacking animation to finish, then resolve and animate sequentially.
- Initial random layouts are not auto-resolved. Any pre-existing match remains until a qualifying move/spawn/cascade reaches it.

## Spawn timing

- A spawn is created in simulation immediately after every successful move, but its rise animation is revealed after the current roll/topple/merge sequence reaches a safe point.
- An unmatched rise animation does not block further input. A spawn that immediately matches does block input until its merge begins.
- The incoming cube is already logically occupied while rising. A roll aimed into it is rejected as occupied; there is currently no visible roll-forward/rollback animation and no special collision-stacking behavior.

## Controls and presentation

- Tap/click a cube to select it. Swipe/drag from it to roll or topple in the screen-relative direction. Swipe threshold: 24 px.
- Swipe horizontally from empty board space to rotate the isometric camera in the swipe direction by ±90° per gesture.
- Mouse wheel or two-finger pinch zooms; user zoom is clamped to `0.55–2.2`.
- `Q`/`E` rotate the camera −/+90°.
- The only persistent DOM controls are the upper-left sound-scale selector and upper-right `?` help button. The help modal explains the core loop and closes with `Begin`, Escape, or a backdrop click.
- The camera is orthographic and automatically widens for board extent and tower height.
- Board note names are intentionally hidden. Drone-playing stacks are intentionally **not** highlighted. Match pulses, selection ring, roll, topple, rise, and staggered stack animations remain.

## Audio behavior

- All sound is procedural Web Audio; no audio assets are required. Audio unlocks on the first pointer or keyboard interaction.
- Each cube color has a related mellow timbre (velvet bell, warm mallet, rounded flute, soft reed, quiet organ, or airy chime). The color voice follows rolls, topples, rises, stack arpeggios, and tower drones.
- Grid pitches use a repeating 14-step D-rooted sound field. The upper-left selector offers Lydian, Major, Dorian, Aeolian, Major Pentatonic, Minor Pentatonic, Mixolydian, Hirajōshi, and Raga Yaman pitch collections. Tile step is `positiveModulo(column + row * 2, 14)`: horizontal movement advances one scale step; vertical movement advances two scale degrees.
- A roll plays the source tile, then the destination tile 140 ms later.
- A topple plays the source/bottom tile once, then every landing tile in falling order at 105 ms spacing.
- Each absorbed stacking layer plays an ascending arpeggio at 130 ms spacing. Seven-note scales build a tertian seventh chord and then repeat its stable chord tones in higher octaves; five-note scales retain their every-other-degree motion. The final layer receives a quiet high accent.
- A rising cube plays its tile one octave lower.
- Every active stack of height >1 joins the background drone pool. Stacks are chosen randomly while avoiding an immediate repeat where possible; a new chord begins every 8.5–14 seconds and lasts 17–23 seconds.
- Promotion into a 2 × 2 × 2 cube plays an eight-layer descending assembly arpeggio that resolves into the low root, followed by a dub stab as the visual construction completes. Promoted cubes also add an independent dub-chord scheduler and play an immediate dub stab whenever they roll. Compact five-note chords derive from grid position and use a long decaying envelope, soft saturation, stereo chorus, layered oscillators, warm midrange resonance, a filtered noise transient, and dark feedback echoes.
- A drone derives one voice per stack layer in diatonic thirds from the stack's tile, folded into roughly 73–880 Hz. Voices combine detuned sine fundamentals, triangle air, stereo spread, filtered noise, slow pitch drift, and a very slow low-pass LFO (0.04–0.07 Hz).
- Global processing uses compression, a 10-second convolution reverb, and a 565 ms filtered delay with 0.76 feedback. Drone changes fade existing voices and restart the selection cycle.
- Stack-drone membership is synchronized whenever stack state changes. The old drone-activity listener API remains but the visual highlight consumer was removed.

## Architecture and files

- Stack: TypeScript 6, Vite 8, Three.js 0.185, browser Web Audio API. No physics engine or external assets.
- [`src/simulation/gameState.ts`](./src/simulation/gameState.ts): mutable, renderer-independent grid state; roll/topple, height clearance, spawning, band extraction, roll/topple/spawn/cascade matching, scoring. Inactive cube records are reused for new topple landings.
- [`src/main.ts`](./src/main.ts): composition root that wires the simulation, controller, views, input, audio, and HUD together.
- [`src/game/GameController.ts`](../src/game/GameController.ts): gameplay orchestration, input-lock state, animation sequencing, spawn reveal timing, audio results, and scoped cascade coordination. Simulation mutations remain immediate; visual resolution waits for the relevant animation.
- [`src/render/GameView.ts`](../src/render/GameView.ts), [`src/render/BoardView.ts`](../src/render/BoardView.ts), and [`src/render/CubeView.ts`](../src/render/CubeView.ts): Three.js scene/camera lifecycle, board surface, cube meshes, picking, camera-relative swipe mapping, and animation primitives.
- [`src/input/InputController.ts`](../src/input/InputController.ts): pointer, swipe, pinch, wheel, and keyboard conversion into logical actions without importing simulation state.
- [`src/ui/Hud.ts`](../src/ui/Hud.ts): the compact, accessible sound-scale selector.
- [`src/audio/soundscape.ts`](./src/audio/soundscape.ts): scale mapping, transient notes, stack arpeggios, drone scheduler, synthesis, reverb, delay, and cleanup.
- [`src/styles.css`](./src/styles.css) and [`index.html`](./index.html): responsive shell and DOM HUD.
- Root [`vite.config.ts`](../../vite.config.ts) supports the multi-game workspace and strict localhost port 8080. Root [`scripts/build-game.mjs`](../../scripts/build-game.mjs) builds one game into `dist/cubeflip`.

Keep rules in the simulation module and treat Three.js objects as a view adapter. Preserve `MatchBand.fromLevel` and `ToppleLanding.targetLevel`; these two absolute-level values encode most of the hard matching behavior.

## Known problems / risks

- The scoped cascade fix is the latest change and passed an isolated simulation reproduction, but has not yet received broad manual regression playtesting.
- Save/load, undo, replay, tutorial, objective, win condition, and an effective game-over condition are still intentionally absent (`gameOver` is currently always reset to false). The simulation now accepts an injectable random source and has Vitest regression coverage for the documented matching, topple, cascade, and spawn rules.
- Endless growth is literal: board tiles, cube meshes, and camera framing can grow without bound. Long sessions will shrink the board visually and increase draw calls/memory.
- Drone oscillator count scales with stack height and long voices overlap; extreme towers/long sessions need an audio voice cap.
- Keyboard arrows are world-axis based while pointer swipes are camera-relative, so keyboard direction can feel inconsistent after rotation.
- Spawn collision currently blocks a roll without a physical rollback or stacking response.
- Initial random boards may contain unresolved matches.
- Matching/cascade anchor order can still feel surprising in very dense multi-component layouts; retain screenshots plus serialized cube state when reporting future edge cases.
- The production bundle emits Vite's >500 kB chunk warning because Three.js is bundled monolithically.
