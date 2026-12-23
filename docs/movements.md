# Movements and props

How Claude makes the character act, and how it teaches him something new. For what the project is and
how to run it, see the [README](../README.md).

The character is called Cog in the tools. The glass character plays every movement with his eyes,
hands and body. **Props, clothes and floating symbols show only on the pixel character**, at
`http://127.0.0.1:5211/`, until they are redrawn for the glass one.

## Commands

A command looks like this:

```json
{"do": "hop", "mood": "alert", "say": "Build failed", "sound": "chirp"}
```

Give any mix of fields. Moods last a few seconds unless `"stay": true`. Messages are at most
140 characters; if several arrive together each waits to be read, and only the newest five
are kept. Click the bubble, or the character, to dismiss one.

To play a short scene, put the later beats in `then`. Each waits for the one before:

```json
{"do": "peek", "mood": "curious", "then": [{"do": "tinker"}, {"mood": "happy", "say": "Fixed!"}]}
```

Movements can be aimed at a point, [right, down] from the middle, and given a prop:

```json
{"do": "throw", "at": [40, -20], "with": "ball"}
```

## Building blocks

Movements and props are building blocks, and movements can be built from others. There are two
places they live, but Cog uses them as one set:

| Where | What | In the repository |
| --- | --- | --- |
| `data/` and the lists in `src/` | What every Cog starts with | Yes |
| `data/local/` | What this Cog has learned, and the life it has led | No, Git ignores it |

Whatever agents teach goes to `data/local/`, or the app's own data folder once it is installed. If
a name is in both, this Cog's own version wins, and forgetting it brings the original back. A block that others are built from can't be forgotten.
Whoever looks after the starting set can add to it with, for example,
`npm run share -- movement clap`. No agent has a tool for that.

## Teaching Cog new movements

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
{"name": "wave-flag", "props": {"pennant": {"rows": ["hrrr", "hrrr", "h...", "h..."], "colours": {"h": "#b98352", "r": "#ff7b6b"}, "grip": [0, 3]}},
 "frames": [{"at": 0, "holdRight": "pennant", "right": [7, -10], "tiltRight": -20}, {"at": 0.5, "tiltRight": 40}]}
```

It plays at once and is saved, so `{"do": "double-nod"}` works from then on; `"keep": false` tries it
without saving, and `cog_forget` removes it. A frame can set `lean`, `squash`, `crouch`,
`antenna`, `look`, `left` and `right` (hands), `eyes`, `glow`, `bulb`, `emote`, `sound` and
`jump`. Each field glides between the frames that mention it. Limits: 24 frames, 10 seconds,
and no fast flashing. Props drawn for one movement become blocks that any other can use.

## Clothes

Clothes are props with one more field, `on`: `head`, `neck`, `chest` or `back`. They are the same
rows of pixels, and the grip sits on that spot instead of in a hand. `cog_prop` draws one and
`cog_wear` sets everything Cog has on.

- One thing to a spot, so Cog never wears more than four.
- Each spot has a box the drawing must fit in, set in `src/props.ts`. None of them reaches the
  glass, so the eyes are always clear, and Cog can't outgrow a small window.
- Designs are agreed with the user before they are drawn. None have been chosen yet.

## The life record

`life.json`, kept in the same place, holds names, counts and dates: what was learned, played, used and visited. It
never holds what was said or what a job was about. Time spent in places is from when Cog had scenes;
it is kept but nothing uses it. Read it, change it, or delete it to start afresh.
Movements can have `vibes`, such as `nature`; they are counted, but nothing uses them yet.

## Playing with the pixel character

He reacts to the mouse in ways the glass one doesn't, because clicking and dragging the glass one opens
the brain and moves him.

- Poke the body, face or antenna. Keep poking and see how patience runs out.
- Click the key three times to wind Cog up.
- Stroke back and forth over its head without clicking.
- Pick it up, drop it, throw it at a wall.
- Leave it alone for about 100 seconds; then visit gently, or not.

None of these work while Cog is busy with a job.
