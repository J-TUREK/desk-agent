# Desk agent

Cog is a small wind-up automaton that lives in a browser tab: an original pixel
character that reacts to you, and that an agent can control.

```bash
npm install
npm start      # everyday use: http://127.0.0.1:5211, reachable only from this Mac
npm run dev    # the same address, reloading as the code changes
npm test
```

## Letting an agent control Cog

Claude Code sessions opened in this folder pick up `.mcp.json` and ask you to approve it.
To use Cog from every project, run this once:

```bash
claude mcp add --scope user cog -- node ~/Documents/desk-agent/mcp/server.ts
```

Cog must be running with its tab open. The agent gets five tools: `cog` (act, feel, speak,
make a sound, change scene, start or end a job), `cog_teach`, `cog_paint`, `cog_forget` and
`cog_status`. A command looks like this:

```json
{"do": "hop", "mood": "alert", "say": "Build failed", "sound": "chirp"}
```

Give any mix of fields. Moods last a few seconds unless `"stay": true`. Messages are at most
140 characters; if several arrive together each waits to be read, and only the newest five
are kept. Click the bubble, or poke Cog, to dismiss one.

To play a short scene, put the later beats in `then`. Each waits for the one before:

```json
{"do": "peek", "mood": "curious", "then": [{"do": "tinker"}, {"mood": "happy", "say": "Fixed!"}]}
```

### While the agent is busy

This is what Cog is mostly for. An agent sends `{"work": "Building a space scene"}` before it
starts on anything slow. Cog turns its back, gets out its tools and works beside a label showing
the job and the time so far. It says so when a job drags on, and ignores the mouse until it's done.

- Anything else the agent sends is performed straight away; then Cog goes back to work. So the
  first part of a show can play while the next is being made.
- `{"work": false, "mood": "happy", "say": "Ready!"}` ends the job.
- After ten minutes without a word from any agent, Cog assumes the job is over and stops.
- All of this runs in the window. It costs the agent one message at each end.

### Painting backgrounds

With `cog_paint` an agent invents scenery, again as data: a sky, a floor (or `"none"`) and up to
40 layers of sprites, circles, rects and hills. Layers can repeat, scatter, drift, sway and
twinkle, and can sit behind Cog or in front.

```json
{"name": "night", "sky": ["#1b1838", "#2a2350"], "floor": "none", "float": true, "layers": [
  {"rect": [1, 1], "colour": "#ffffff", "scatter": 25, "at": [0, 40], "drift": [0, 12]},
  {"circle": 9, "colour": "#fff2a8", "at": [28, -60]}
]}
```

`{"scene": "night"}` brings it back later, and `{"scene": "desk"}` goes home. Scenes live in
`data/scenes.json`. The format and its limits are in `src/scene.ts`.

### Teaching Cog new movements

With `cog_teach` an agent invents a movement from a few key poses, with no code changes:

```json
{"name": "nod", "about": "Yes", "repeat": 2, "frames": [
  {"at": 0, "look": [0, -1]},
  {"at": 0.25, "look": [0, 1], "squash": 0.12},
  {"at": 0.5, "look": [0, -1], "squash": 0}
]}
```

Cog can hold props too: racket, ball, wrench, hammer, broom, oil-can, cloth, mug, blueprint and
magnifier. `holdLeft` and `holdRight` put one in a hand, `tiltLeft` and `tiltRight` turn it, and
`item`, `itemAt` and `itemTilt` show one loose prop, such as a ball in flight. If nothing fits,
the agent can draw its own in `props`, up to 16 by 24 pixels:

```json
{"name": "cheer", "props": {"flag": {"rows": ["hrrr", "hrrr", "h...", "h..."], "colours": {"h": "#b98352", "r": "#ff7b6b"}, "grip": [0, 3]}},
 "frames": [{"at": 0, "holdRight": "flag", "right": [7, -10], "tiltRight": -20}, {"at": 0.5, "tiltRight": 40}]}
```

It plays at once and is saved, so `{"do": "nod"}` works from then on; `"keep": false` tries it
without saving, and `cog_forget` removes it. A frame can set `lean`, `squash`, `crouch`,
`antenna`, `look`, `left` and `right` (hands), `eyes`, `glow`, `bulb`, `emote`, `sound` and
`jump`. Each field glides between the frames that mention it. Limits: 24 frames, 10 seconds,
and no fast flashing. Saved movements live in `data/animations.json`, which you can edit by hand.

How a command travels: agent → `mcp/server.ts` → `server/hub.ts` → the open tab.
The server stores only learned movements and scenes, checks every command against the vocabulary, and refuses requests
from other websites. Any program running on this Mac can send commands.

## Things to try

- Poke the body, face or antenna. Keep poking and see how patience runs out.
- Click the key three times to wind Cog up.
- Stroke back and forth over its head without clicking.
- Pick it up, drop it, throw it at a wall.
- Leave it alone for about 100 seconds; then visit gently, or not.

None of these work while Cog is busy with a job.

## Where things are

| File | What it holds |
| --- | --- |
| `src/moods.ts` | The 12 moods, as data. Add an entry to add a mood. |
| `src/actions.ts` | Hop, wave, tinker and so on. |
| `src/animation.ts` | Movements as data: the format, its limits, and playback. |
| `src/sprites.ts` | Eye shapes and the symbols that float above Cog. |
| `src/props.ts` | Things Cog can hold, as pixel drawings. Add an entry to add a prop. |
| `src/scene.ts`, `src/scenes.ts` | Backgrounds as data: the format and its limits, and the desk. |
| `src/stage.ts` | Draws the background, moves it, and changes from one to another. |
| `src/worker.ts` | What Cog does while an agent is busy. |
| `src/sounds.ts` | Sounds, as lists of tones. |
| `src/cog.ts` | Reflexes and body physics. No drawing, no browser, no model calls. |
| `src/draw.ts` | Draws Cog into a pixel buffer; also works out which part was clicked. |
| `src/command.ts` | What a command may contain, and the checks on it. |
| `src/performer.ts` | Plays commands and times speech bubbles. |
| `src/link.ts` | The tab's connection to the local server. |
| `server/hub.ts` | Local server; runs inside Vite, so there is one thing to start. |
| `server/library.ts` | Saves movements and scenes in `data/`. |
| `mcp/server.ts` | The agent's tools. |
| `src/main.ts` | Window, pointer, buttons, animation loop. |

## Decisions

- TypeScript and canvas in a browser tab first; Tauri later.
- Reflexes never wait for a model.
- Only agents and the mouse change how Cog feels. There are no mood buttons.
- The agent sends data only. It never writes or runs HTML, CSS or JavaScript in the app.
- The mood, action and sound lists are meant to grow.
- The agent will read a short preferences summary, never the raw interaction log,
  because whatever it reads goes to the model provider.

## Steps

1. **Cog comes alive** (built): drawing, moods, sounds, reflexes.
2. **Agent control** (built): a local server, an MCP server and speech bubbles.
3. **New animations** (built): the agent submits key poses and timings; validated, saved, reused.
4. **Working state and backgrounds** (built): Cog acts out longer jobs; agents paint scenery.
5. Learning: a readable local record of interactions and preferences that can be edited or cleared.

## Later

- **Tools and agentic tooling.** Agree what each tool may do before adding it.
- **Notification triage (possible).** Email first, then Teams. Classify as `interrupt`,
  `digest` or `ignore` with a short reason, and learn from corrections. Read-only.
  Message content is untrusted: the part that reads it passes on only a category and a short
  summary. No work accounts without the employer's approval. Before building, set out what
  message data goes to a model provider.
- **Less distraction (possible).** A longer-term aim, not the core of the project.

## Parked: physical form

Not being built yet.

- Inspired by [Tiny Engineer](https://github.com/jamro/tiny-engineer).
- Simple actions (movement, light, position) that a model can combine creatively.
- Pixel display option: Waveshare ESP32-S3 RGB Matrix, 64x64.
