# Desk agent

A small character who sits in the corner of your screen, and a brain that keeps track of your work
and what matters to it. Claude keeps the brain up to date as you work together, and uses the
character to get your attention when it needs you.

![The brain: a dial with Now in the middle, Next and Later around it, and an outer ring of background](docs/brain.png)

*The brain, showing the made-up example that comes with the app.*

- **It knows what comes first, and why.** Work is laid out as Now, Next and Later. Each item says why
  it is where it is, and which things about you made the difference.
- **It stays on your computer.** There is no account and no cloud storage. The app loads nothing from
  the internet.
- **It is a desktop app** for Mac and Windows.

The app is called Cog for now, after the first version. Its final name is still open.

## Get started

You need [Node.js](https://nodejs.org). It was built with version 25.

```bash
npm install
npm run app
```

The character appears at the bottom right of your screen. Click him to open the brain, then choose
**Look at an example** to see it full.

To connect Claude Code, run this once, in any folder. The app must be running when Claude uses it:

```bash
claude mcp add --transport http --scope user cog http://127.0.0.1:5211/mcp
```

Then tell Claude what you're working on, and ask it to put it in the brain.

### Make an app to install

| For | Command | What it makes, in `release/` |
| --- | --- | --- |
| Mac | `npm run package` | `Cog.app`, in a folder named after the Mac's processor |
| Windows | `npm run package -- --win --x64` | `Cog Setup 0.1.0.exe`, and a zip |

An installed app needs neither Node.js nor this folder. Neither app has a trusted signature, so
Windows will warn before installing and a work PC may block it. The Windows version builds, but has
not been tested on Windows yet.

## The character

He is a glass lens held in two copper rings, with floating hands.

- **Click** him to open or close the brain. Esc closes it too.
- **Drag** him anywhere. He'll be there next time.
- He watches your mouse wherever it is on the screen, and dozes after five minutes without you.
- At rest, his light is the colour of the area that has most of your focus.
- Clicks beside him go through to whatever is underneath.

The icon in the menu bar (the tray on Windows) opens the brain, hides him, puts him back in the
corner, turns on sounds, which start off, and shows where your data is kept. An installed app can also
open when you log in.

## The brain

### Inside: your work

Items sit in **Now**, **Next** or **Later**, and belong to one of four areas:

| Area | What goes there |
| --- | --- |
| Deep work | Planned work that needs focus |
| Issues | Problems that come up |
| Questions | People waiting for an answer from you |
| Open items | Chats and email threads that may need nothing from you. Not tasks yet |

- Tasks are S, M, L or XL, and can be ongoing. **Size never decides priority.**
- New things never push planned work out of its place.
- With more than nine items outside Now, only Now keeps its names. Choose an area to open the rest.

### Outside: what matters to it

The outer ring is background about you, such as your role, goals, meetings and the people you work
with. It informs everything and is never ranked. It starts with nine sections, each with a question.
You or Claude can fill them in, add more or remove any of them.

### Connections: how the two meet

Claude reads the whole ring for every item, but connects a detail only if it changed something. The
test is: *without this detail, would anything about the item be different?*

- Each connection says what it changed, and whether it was **decisive** or **helped**.
- There is no limit, and one section can give several.
- Connected sections light up, brighter for more weight. The strongest turns to the top.
- You can change any weight, and Claude can't change it back.

### Who can change what

You can change everything. Claude can move items without asking, but every move must come with its
evidence, such as something you said or wrote. The brain lists the three latest changes, each with an
Undo, and an item offers one when Claude was the last to change it.

## Your data

| How you run it | Where the brain is kept |
| --- | --- |
| `npm run app` | `data/local/brain.json` in this folder, which Git ignores |
| Installed on a Mac | `~/Library/Application Support/Cog/brain/` |
| Installed on Windows | `%APPDATA%\Cog\brain\` |

- It is one readable JSON file. If it has a mistake in it, the app says so and never overwrites it.
- **What Claude reads from the brain goes to the company that runs the model**, like anything else in a conversation.
- The brain has no access of its own. It learns only what you type in, or what Claude can already
  reach and passes on, such as a Teams or SharePoint connector.
- Claude is told to save short summaries, never whole messages, passwords, health details or anything
  told in confidence. That is an instruction, not something the app can enforce.
- The local server refuses other computers and other websites. Any program running on your own
  computer can use it.

## What Claude can do

| Tool | What it does |
| --- | --- |
| `brain_look` | Reads the work, the ring and recent changes |
| `brain_item` | Adds, changes, moves or finishes an item |
| `brain_ring` | Adds or corrects a detail, or asks you a question |
| `brain_remove` | Removes something, or undoes a change |
| `cog` | Makes the character act, show a mood, speak or work on a job |
| `cog_status` | Checks what he is doing and what he has learned |
| `cog_teach`, `cog_prop`, `cog_wear`, `cog_forget` | Movements, props and clothes: see [Movements and props](docs/movements.md) |

A message to him looks like this:

```json
{"mood": "happy", "say": "Build passed"}
```

Before a longer job, Claude sends `{"work": "Fixing the build"}`. He works away under a label with the
job and the time so far, until Claude sends `{"work": false}` or ten minutes pass without a word.

## Working on the code

```bash
npm test         # all the tests
npm run check    # types only
npm run dev      # the pages in a browser, reloading as the code changes
```

`npm run dev` serves them at `http://127.0.0.1:5211`: `/brain.html`, `/corner.html`, and at `/` the
first version of the character, drawn in pixels. The desktop app uses the same address, so if it
starts while `npm run dev` is running, it shares that server and its data.

Claude Code sessions opened in this folder find the tools through `.mcp.json`, and ask you to approve
them.

```text
app/              the desktop app
  main.ts         windows, mouse and menu
  serve.ts        the local server, inside the app
  preload.ts      the few things the pages may ask of the app
server/
  hub.ts          every request comes through here
  brain.ts        checks changes to the brain and saves them
  library.ts      saves the movements and props he has learned
  life.ts         counts of what he has done
mcp/
  tools.ts        what each of Claude's tools does
  server.ts       the same tools, for clients that start a program instead of using /mcp
src/
  brain.ts        the brain's rules, with no files, clock or drawing
  example.ts      the made-up example
  desk/           what you see: the character (glass, corner) and the brain (layout, dial, page)
  cog.ts          his reflexes and moods
  command.ts      what a command may contain
  performer.ts    plays commands and times speech bubbles
  worker.ts       what he does during a job
  link.ts         keeps each page connected to the server
  moods.ts, actions.ts, moves.ts, animation.ts, props.ts, sounds.ts, sprites.ts
                  what he can feel, do, hold and play
  main.ts, draw.ts, pixels.ts
                  the pixel version
```

## Decisions

- **Electron, not Tauri.** The local server already runs on Node, so it can live inside the app, and
  the same code makes the Mac and Windows versions.
- **The rules sit apart from everything else.** `src/brain.ts` takes a change and returns a new brain,
  so every rule can be tested on its own.
- **Reflexes never wait for a model.** He reacts at once, whether or not Claude is connected.
- **Claude sends data, never code.** Everything is checked, and shown only as text or movement.
- **Calm.** Few lines, no pulsing, no scenery.
- **One design.** The character and the brain belong together, and new designs are agreed before they
  are built.

## Not done yet

- Choosing a name.
- Testing on Windows.
- Props, clothes and floating symbols work only on the pixel character. They need redrawing for the
  glass one.
- **Ideas:** showing recently finished agent sessions, pending actions and notifications. Sorting
  notifications would be read-only, starting with email and then Teams.
- **Parked:** a physical version, inspired by [Tiny Engineer](https://github.com/jamro/tiny-engineer),
  perhaps with a Waveshare ESP32-S3 64x64 pixel display.

## How it got here

It began as Cog, a pixel wind-up toy in a browser tab that Claude could make hop, talk and look busy.
Along the way it had scenes, postcards and a pile of blocks that grew as it learned. Those were
dropped, because they took up the screen without helping anyone work. What stayed is the character's
behaviour, now in glass, and the idea that grew into the brain: something that knows enough about you
to tell what matters now.
