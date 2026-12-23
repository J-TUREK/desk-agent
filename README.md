# Desk agent

Cog is a small character who lives in the bottom right corner of your screen. Agents can control him,
and clicking him opens his brain: your work laid out as now, next and later, inside a ring of what
matters to it.

```bash
npm install
npm run app      # the desktop app, run from this folder
npm run package  # makes the app for this Mac in release/
npm run package -- --win --x64  # and the Windows installer
npm test
```

`npm run dev` serves the same pages in a browser while working on them: `/` (the first pixel Cog),
`/corner.html` and `/brain.html`. If it is running, the desktop app shares its server and data.

## The desktop app

- **Click him** to open or close the brain. Esc closes it too. **Drag him** anywhere; he stays there.
- Clicks beside him go through to whatever is underneath.
- The menu bar icon (the tray on Windows) shows or hides him, turns sounds on, opens the app at login,
  and shows where your data is kept.
- Run from this folder, data is in `data/local/`. Installed, it is in your own user folder:
  `~/Library/Application Support/Cog/brain` or `%APPDATA%\Cog\brain`.
- The app loads nothing from the internet. Its server answers only this computer.
- It is not signed. Windows will warn before installing it, and a work PC may block it.

## The brain

- **Outer ring**: background about you, in sections. It informs and never ranks. An agent reads all
  of it for every task.
- **Connections**: a detail is connected to a task only if it changed something: without it, would
  anything be different? Each connection says what it changed, and is `decisive` or `helped`.
  There is no limit, and one section can give several. The rest of the ring counts as considered.
- You can change any weight. Agents can't change it back.
- **Inside**: items in Now, Next and Later, in four areas. An agent can move them, but must give its
  evidence, and every change can be undone.

Agents use `brain_look`, `brain_item`, `brain_ring` and `brain_remove`.

## Letting an agent control Cog

Claude Code sessions opened in this folder pick up `.mcp.json` and ask you to approve it.
To use Cog from every project, run one of these once. The first needs only the app, so it suits a PC
without this folder:

```bash
claude mcp add --transport http --scope user cog http://127.0.0.1:5211/mcp
```

```bash
claude mcp add --scope user cog -- node ~/Documents/desk-agent/mcp/server.ts
```

Cog must be running. Apart from the brain, the agent gets six tools: `cog` (act, feel, speak,
make a sound, start or end a job), `cog_teach`, `cog_prop`, `cog_wear`, `cog_forget` and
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

Movements can be aimed at a point, [right, down] from the middle, and given a prop:

```json
{"do": "throw", "at": [40, -20], "with": "ball"}
```

### While the agent is busy

This is what Cog is mostly for. An agent sends `{"work": "Fixing the build"}` before it
starts on anything slow. Cog turns its back, gets out its tools and works beside a label showing
the job and the time so far. It ignores the mouse until it's done.

- Anything else the agent sends is performed straight away; then Cog goes back to work. So the
  first part of a show can play while the next is being made.
- `{"work": false, "mood": "happy", "say": "Ready!"}` ends the job.
- After ten minutes without a word from any agent, Cog assumes the job is over and stops.
- All of this runs in the window. It costs the agent one message at each end.

### Building blocks

Movements and props are building blocks, and movements can be built from others. There are two
places they live, but Cog uses them as one set:

| Where | What | In the repository |
| --- | --- | --- |
| `data/` and the lists in `src/` | What every Cog starts with | Yes |
| `data/local/` | What this Cog has learned, and the life it has led | No, Git ignores it |

Whatever agents teach goes to `data/local/`. If a name is in both, this Cog's own version wins,
and forgetting it brings the original back. A block that others are built from can't be forgotten.
Whoever looks after the starting set can add to it with, for example,
`npm run share -- movement clap`. No agent has a tool for that.

### Clothes

Clothes are props with one more field, `on`: `head`, `neck`, `chest` or `back`. They are the same
rows of pixels, and the grip sits on that spot instead of in a hand. `cog_prop` draws one and
`cog_wear` sets everything Cog has on.

- One thing to a spot, so Cog never wears more than four.
- Each spot has a box the drawing must fit in, set in `src/props.ts`. None of them reaches the
  glass, so the eyes are always clear, and Cog can't outgrow a small window.
- Designs are agreed with the user before they are drawn. None have been chosen yet.

### The life record

`data/local/life.json` holds names, counts and dates: what was learned, played, used and visited. It
never holds what was said or what a job was about. Time spent in places is from when Cog had scenes;
it is kept but nothing uses it. Read it, change it, or delete it to start afresh.
Movements can have `vibes`, such as `nature`; they are counted, but nothing uses them yet.

### Teaching Cog new movements

Most movements are made from others. `src/moves.ts` holds the shared ones (look, listen, talk,
point, press, take, give, equip, zap, throw and more), and `cog_teach` chains them:

```json
{"name": "suit-up", "steps": [{"do": "equip", "with": "gauntlet"}, {"do": "zap"}]}
```

Leave out `at` or `with` and whoever plays the movement can supply them. When nothing suitable
exists, an agent gives a few key poses instead:

```json
{"name": "double-nod", "about": "Yes, yes", "repeat": 2, "frames": [
  {"at": 0, "look": [0, -1]},
  {"at": 0.25, "look": [0, 1], "squash": 0.12},
  {"at": 0.5, "look": [0, -1], "squash": 0}
]}
```

Cog can hold props too: racket, ball, wrench, hammer, broom, oil-can, cloth, mug, blueprint,
magnifier, gauntlet, tablet, wand, flag and beam. `holdLeft` and `holdRight` put one in a hand, `tiltLeft` and `tiltRight` turn it, and
`item`, `itemAt` and `itemTilt` show one loose prop, such as a ball in flight. If nothing fits,
the agent can draw its own in `props`, up to 16 by 24 pixels:

```json
{"name": "cheer", "props": {"flag": {"rows": ["hrrr", "hrrr", "h...", "h..."], "colours": {"h": "#b98352", "r": "#ff7b6b"}, "grip": [0, 3]}},
 "frames": [{"at": 0, "holdRight": "flag", "right": [7, -10], "tiltRight": -20}, {"at": 0.5, "tiltRight": 40}]}
```

It plays at once and is saved, so `{"do": "double-nod"}` works from then on; `"keep": false` tries it
without saving, and `cog_forget` removes it. A frame can set `lean`, `squash`, `crouch`,
`antenna`, `look`, `left` and `right` (hands), `eyes`, `glow`, `bulb`, `emote`, `sound` and
`jump`. Each field glides between the frames that mention it. Limits: 24 frames, 10 seconds,
and no fast flashing. Props drawn for one movement become blocks that any other can use.

How a command travels: agent → `mcp/server.ts` → `server/hub.ts` → the open tab.
The server stores only building blocks and the life record, checks every command against the vocabulary, and refuses requests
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
| `src/moves.ts` | The shared movements that others are built from. |
| `src/sprites.ts` | Eye shapes and the symbols that float above Cog. |
| `src/props.ts` | Things Cog can hold, as pixel drawings, and the spots where one can be worn. |
| `src/worker.ts` | What Cog does while an agent is busy. |
| `src/sounds.ts` | Sounds, as lists of tones. |
| `src/cog.ts` | Reflexes and body physics. No drawing, no browser, no model calls. |
| `src/pixels.ts` | The pixel buffer. Each pixel is made of 2 by 2 smaller ones: positions count whole pixels, while tilted props and arms are drawn on the small ones. |
| `src/draw.ts` | Draws Cog into a pixel buffer; also works out which part was clicked. |
| `src/command.ts` | What a command may contain, and the checks on it. |
| `src/performer.ts` | Plays commands and times speech bubbles. |
| `src/link.ts` | The tab's connection to the local server. |
| `server/hub.ts` | Local server; runs inside Vite, so there is one thing to start. |
| `server/library.ts` | Reads the starting set and this Cog's own as one, and saves what is learned. |
| `server/life.ts` | The life record. |
| `scripts/share.ts` | Adds something learned to the starting set. |
| `mcp/server.ts` | The agent's tools. |
| `src/main.ts` | The browser page: pointer, buttons, animation loop. |
| `mcp/tools.ts` | What each tool does, shared by `mcp/server.ts` and the app's `/mcp` address. |
| `src/brain.ts` | The brain's rules: items, details, weights, evidence, undo. No storage, no browser. |
| `server/brain.ts` | Checks changes to the brain and saves them. |
| `src/desk/glass.ts` | Draws the glass character (Gimbal: a lens held in two copper rings). |
| `src/desk/corner.ts` | The corner window. |
| `src/desk/layout.ts`, `src/desk/dial.ts` | Where things go on the dial, and drawing it. |
| `src/desk/page.ts` | The brain window: panels and forms. |
| `app/main.ts` | The desktop app: windows, mouse, menu. `app/serve.ts` is its server. |

## Decisions

- The desktop app uses Electron, not Tauri as first planned: the server already runs on Node, so it
  runs inside the app, and the same code makes the Mac and Windows versions.
- He is only ever drawn in the corner window. The brain opens underneath him.
- Reflexes never wait for a model.
- Only agents and the mouse change how Cog feels. There are no mood buttons.
- The agent sends data only. It never writes or runs HTML, CSS or JavaScript in the app.
- Movements and props are JSON, because that is what agents write and what can be checked strictly.
- Cog lives in a small corner window, so no scenery: it took agents too long to make and there was no
  room for it. The window is see-through around Cog.
- The mood, action and sound lists are meant to grow.
- Cog has no accounts or access of its own. It learns only what the user's Claude session can already
  reach, such as a SharePoint connector, and passes on. What it keeps is stored only on this Mac.
- Whatever an agent reads back from Cog goes to the model provider, so it gets short summaries.
- Cog and his brain must share one design. Designs are agreed with the user before they are built.

## Steps

1. **Cog comes alive** (built): drawing, moods, sounds, reflexes.
2. **Agent control** (built): a local server, an MCP server and speech bubbles.
3. **New animations** (built): the agent submits key poses and timings; validated, saved, reused.
4. **Working state** (built): Cog acts out longer jobs.
5. **Shared movements** (built): new movements are assembled from others.
6. **A life record** (built), and clothes made as props. Tried and dropped: staged looks, a pile of
   learned blocks, scenes and postcards.
7. **The brain and the desktop app** (built): the brain opens from Cog. Stored only on this computer, and every
   item can be corrected or deleted. Two rings. The outer
   ring is background about the user (role, company, people, goals, routines), which informs the
   inner ring and never ranks. The inside is today, laid out as now, next and later.
   - Sections (such as deep work, issues, questions) hold items and grow with how many they hold.
     Items are small, medium, large or extra large, and can be ongoing. Now can hold several.
   - Size never decides priority, and new things never push planned tasks out of place.
   - Open items are for triage: chats and email threads the user was added to that may need
     nothing from them. An item becomes a task only when there is evidence that it is one.
   - An agent may move items over MCP without asking when it has evidence for the change, such as
     what the user told Claude or wrote in Teams. The evidence is shown, and a move can be undone.
   - Outer ring sections are a starting set, not fixed. Over MCP they can be added, filled in or
     removed, and none is required.
   - Each outer section holds details, each with its source. The user can correct, add or remove
     them, and the ring shows where a useful detail is missing. An item shows which details inform it.
   - Now and the outer ring draw the eye. Next and Later stay folded back until they are opened.
   - The base is the round 5 dial with clusters: thin rings, coloured section arcs, and small clusters
     of points. Now has the most room and widens as it fills. A full rim is a task, a broken rim is
     ongoing, and a loose cloud is an open item.
   - With more than nine items outside Now, only Now keeps its names. The rest shrink to small clusters
     with a count per section; selecting a section opens it out and lists its items.
   - Connected sections light up where they sit, brighter for more weight. Only the strongest turns to
     the top, with one line down to the task.
   - The look is calm, with few lines and no pulsing. The character is Gimbal; the name
     is still open.
   - The glass character doesn't show props or floating symbols yet; they need redrawing to suit him.

## Later

- **Tools and agentic tooling.** Agree what each tool may do before adding it.
- **Notification triage (possible).** Email first, then Teams. Classify as `interrupt`,
  `digest` or `ignore` with a short reason, and learn from corrections. Read-only.
  Message content is untrusted: the part that reads it passes on only a category and a short
  summary.
- **In the brain (ideas):** recently completed agent sessions; notifications and pending actions.
- **Less distraction (possible).** A longer-term aim, not the core of the project.

## Parked: physical form

Not being built yet.

- Inspired by [Tiny Engineer](https://github.com/jamro/tiny-engineer).
- Simple actions (movement, light, position) that a model can combine creatively.
- Pixel display option: Waveshare ESP32-S3 RGB Matrix, 64x64.
