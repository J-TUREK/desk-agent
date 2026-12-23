import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";
import type { Status } from "../server/hub.ts";
import { LIMITS, MAX_ABOUT, MAX_FRAMES, MAX_SECONDS, MAX_TALL, MAX_WIDE, NAME } from "../src/animation.ts";
import { MAX_SAY, MAX_TASK, MAX_THEN, VOCABULARY } from "../src/command.ts";
import { PROPS } from "../src/props.ts";
import { SCENE_LIMITS as S } from "../src/scene.ts";
import { EMOTES, EYES, type EmoteName, type EyeName } from "../src/sprites.ts";

// Stdout carries the MCP protocol, so never console.log in this file.
const COG = process.env.COG_URL ?? "http://127.0.0.1:5211";
const START = "Cog isn't running. The user can start it with: npm --prefix ~/Documents/desk-agent start";

const text = (t: string, isError = false) => ({ content: [{ type: "text" as const, text: t }], isError });

async function call(path: string, body?: object) {
  let res: Response;
  try {
    res = await fetch(COG + path, {
      signal: AbortSignal.timeout(2000),
      ...(body && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch {
    return { error: START };
  }
  const data = (await res.json().catch(() => ({ error: "Something else is answering on Cog's address." }))) as Status & { error?: string };
  return data.error ? { error: data.error } : { ...data, error: undefined };
}

function outcome(windows: Status["windows"]): string {
  if (!windows.length) return `Not shown: no Cog window is open. The user can open ${COG}`;
  if (!windows.some((w) => w.visible)) return "Sent, but Cog's tab is in the background. It will play when the user looks.";
  return "Sent to Cog.";
}

const beat = {
  do: z.string().max(24).optional().describe(`A one-off movement: ${VOCABULARY.do.join(", ")}, or one Cog has learned (cog_status lists them)`),
  mood: z.enum(VOCABULARY.mood).optional().describe("Lasts a few seconds unless stay is true"),
  say: z.string().max(MAX_SAY).optional().describe("Speech bubble, a few words is best. Plain text"),
  sound: z.enum(VOCABULARY.sound).optional().describe("Replaces the mood's own sound"),
  stay: z.boolean().optional().describe("Keep the mood until it is next changed"),
  scene: z.string().max(24).optional().describe("Change the background to desk (home) or a painted one; cog_status lists them. It stays until changed"),
};

const range = ([lo, hi]: readonly [number, number]) => z.number().min(lo).max(hi);
const pair = ([x, y]: (typeof LIMITS)["look" | "left" | "right" | "itemAt"]) => z.tuple([range(x), range(y)]);
const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const hold = z.string().max(24);
const drawing = z.strictObject({
  rows: z.array(z.string().min(1).max(MAX_WIDE)).min(1).max(MAX_TALL).describe('One character per pixel, "." is see-through. Upright, as held on screen right'),
  colours: z.record(z.string().length(1), colour).describe('Such as {"r":"#ff7b6b"}'),
  grip: z.tuple([z.number().min(0).max(MAX_WIDE - 1), z.number().min(0).max(MAX_TALL - 1)]).describe("Pixel that sits in the hand: [across, down]"),
});
const eye = z.enum(Object.keys(EYES) as EyeName[]);
const frame = z.strictObject({
  at: z.number().min(0).max(MAX_SECONDS).describe("Seconds from the start. The first frame is 0; the last one sets the length"),
  lean: range(LIMITS.lean).optional().describe("Sideways tilt, + is screen right"),
  squash: range(LIMITS.squash).optional().describe("+ is short and wide, - is tall and thin"),
  crouch: range(LIMITS.crouch).optional().describe("Knee bend, - is on tiptoe"),
  antenna: range(LIMITS.antenna).optional().describe("0 is upright, + bends to screen right"),
  look: pair(LIMITS.look).optional().describe("Where the eyes point: [across, down]"),
  left: pair(LIMITS.left).optional().describe("Hand on screen left, from its shoulder: [outward, down]. Resting is [3, 8], raised is [7, -10], in front of the belly is [-7, 4]"),
  right: pair(LIMITS.right).optional().describe("Hand on screen right, same as left"),
  eyes: z.union([eye, z.tuple([eye, eye])]).optional().describe("One shape for both, or [left, right]"),
  glow: colour.optional().describe("Eye colour, #rrggbb"),
  bulb: colour.optional().describe("Antenna light, #rrggbb"),
  holdLeft: hold.optional().describe(`Prop in the hand on screen left: ${Object.keys(PROPS).join(", ")}, one drawn in "props", or none`),
  holdRight: hold.optional().describe("Prop in the other hand, same choices"),
  tiltLeft: range(LIMITS.tiltLeft).optional().describe("Degrees the left prop turns about the grip: 0 is upright, 90 points outward, -90 points across the body"),
  tiltRight: range(LIMITS.tiltRight).optional().describe("Same for the right prop"),
  item: hold.optional().describe("One loose prop, such as a ball in the air. Same choices"),
  itemAt: pair(LIMITS.itemAt).optional().describe("Where its grip is, from the point between Cog's feet: [right, down], so -20 is 20 above the desk. Cog is about 34 tall and 30 wide. Moves at a steady speed between frames, so give a few for an arc"),
  itemTilt: range(LIMITS.itemTilt).optional().describe("Degrees clockwise"),
  emote: z.enum(Object.keys(EMOTES) as EmoteName[]).optional().describe("Symbol that floats up once"),
  sound: z.enum(VOCABULARY.sound).optional().describe("Played once"),
  jump: range(LIMITS.jump).optional().describe("Leap at this speed. 95 is a normal hop, about half a second in the air"),
});

serveStdio(() => {
  const server = new McpServer(
    { name: "cog", version: "0.5.0" },
    {
      instructions:
        "Cog is a small pixel automaton on the user's desk: your light, physical presence there. Use it for worthwhile moments: starting a longer job, finishing, failing or needing the user. Don't narrate every step, and never rely on it alone for anything important.\n" +
        "Never leave the user looking at an idle Cog while you prepare something. If a job will take more than about ten seconds, first send cog {work: \"what you're doing\"}, before you think it through or write anything. Cog then acts out the work by itself and says when it's taking a while. Send work again with new words when the job moves on, at least every ten minutes, and always finish with {work: false} plus a word on how it went, including when it failed.\n" +
        "Commands sent during a job are performed straight away, then Cog goes back to work. So for a show, teach and play the first piece as soon as it's ready and prepare the next while it runs. Save pieces for later with play: false. If you can run subagents and the user is happy for you to, give them the slow parts, such as painting scenes, and stay free for the user.\n" +
        "Scenery is yours to invent with cog_paint. Match it to what's happening, and return to desk afterwards.",
    },
  );

  server.registerTool(
    "cog",
    {
      title: "Control Cog",
      description:
        'Make Cog act, feel, speak or make a sound. Give any mix of fields, at least one. Example: {"do":"hop","mood":"alert","say":"Build failed","sound":"chirp"}. Moods bring their own sound, so "sound" is rarely needed. For a short scene, put the later beats in "then": each waits for the one before.',
      inputSchema: z.strictObject({
        ...beat,
        work: z.union([z.string().min(1).max(MAX_TASK), z.literal(false)]).optional().describe('A longer job you are starting, in a few words, such as "Building a space scene". Cog turns round and works on it, ignoring the mouse, until you send false'),
        then: z.array(z.strictObject(beat)).min(1).max(MAX_THEN).optional().describe("Beats to play after this one, in order"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (command) => {
      const r = await call("/api/command", command);
      return r.error !== undefined ? text(r.error, true) : text(outcome(r.windows));
    },
  );

  server.registerTool(
    "cog_teach",
    {
      title: "Teach Cog a movement",
      description:
        'Invent a new movement for Cog from a few key poses. It plays at once and is saved, so later "do" can name it; teaching a learned name again replaces it. Each field moves smoothly from one frame that mentions it to the next, holds after the last, and is left to the mood until first mentioned. Cog is springy, so allow about 0.2s for a pose to be seen. Example: {"name":"nod","about":"Yes","frames":[{"at":0,"look":[0,-1]},{"at":0.25,"look":[0,1],"squash":0.12},{"at":0.5,"look":[0,-1],"squash":0}],"repeat":2}.',
      inputSchema: z.strictObject({
        name: z.string().regex(NAME).describe("Lowercase letters, digits and dashes"),
        about: z.string().max(MAX_ABOUT).optional().describe("What it shows or when to use it"),
        props: z.record(z.string().regex(NAME), drawing).optional().describe("Up to 4 props of your own, by name, when no built-in one fits"),
        frames: z.array(frame).min(2).max(MAX_FRAMES),
        repeat: z.number().int().min(1).max(20).optional().describe(`Times to play it, ${MAX_SECONDS}s at most in all`),
        keep: z.boolean().optional().describe("false plays it without saving, to try it out"),
        play: z.boolean().optional().describe("false saves it without playing, to use later"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async (animation) => {
      const r = await call("/api/teach", animation);
      if (r.error !== undefined) return text(r.error, true);
      return text(`${animation.keep === false ? "Not saved." : `Learned "${animation.name}".`} ${animation.play === false ? "Not played yet." : outcome(r.windows)}`);
    },
  );

  server.registerTool(
    "cog_paint",
    {
      title: "Paint a background",
      description:
        'Invent scenery for Cog, as data. It appears at once and is saved, so later "scene" can name it; painting a known name again replaces it, and naming it "desk" changes home. Positions are pixels from the point between Cog\'s feet: [right, down], so -40 is 40 up. Cog is about 34 tall plus antenna and 30 wide. The view is at least 84 wide with about 75 above the ground, and can be over 200 wide: keep what matters within 40 of the middle, and fill the sides with every, scatter or hills. Layers draw in order. Keep what is right behind Cog plain, and never cover its face. Example: {"name":"meadow","sky":["#7cc6f2","#d5f0f7"],"floor":{"top":"#7bbf5a","edge":"#a5dc7a","low":"#5a9c46"},"sprites":{"daisy":{"rows":[".w.","wyw",".w.",".g."],"colours":{"w":"#ffffff","y":"#ffd166","g":"#3f8a4a"}}},"layers":[{"circle":8,"colour":"#fff2a8","at":[28,-62]},{"hills":[26,90],"colour":"#6fae7f","at":[0,-4]},{"sprite":"daisy","every":19,"at":[4,14],"place":"front","sway":[1,0,4]}]}.',
      inputSchema: z.strictObject({
        name: z.string().regex(NAME).describe("Lowercase letters, digits and dashes"),
        about: z.string().max(80).optional().describe("What it shows or when to use it"),
        sky: z.array(colour).min(1).max(S.sky).describe("Bands of colour from the top down"),
        floor: z.union([z.literal("none"), z.strictObject({ top: colour, edge: colour, low: colour })]).describe('What Cog stands on: its surface, far edge and near strip. "none" for open air'),
        float: z.boolean().optional().describe("Cog hovers, as in space"),
        stay: z.boolean().optional().describe("Cog keeps to the middle and doesn't wander, for scenery built around it, such as a boat"),
        sprites: z.record(z.string().regex(NAME), z.strictObject({
          rows: z.array(z.string().min(1).max(S.wide)).min(1).max(S.tall).describe('One character per pixel, "." is see-through'),
          colours: z.record(z.string().length(1), colour),
        })).optional().describe(`Up to ${S.sprites} pictures for the layers to use`),
        layers: z.array(z.strictObject({
          sprite: z.string().max(24).optional().describe("Exactly one of sprite, circle, rect or hills"),
          circle: range(S.circle).optional().describe("Radius, centred on at"),
          rect: z.tuple([range(S.rectWide), range(S.rectTall)]).optional().describe("[wide, tall], standing on at"),
          hills: z.tuple([range(S.hillTall), range(S.hillWide)]).optional().describe("Rolling ground across the whole view: [height, width of each]"),
          colour: colour.optional().describe("For anything but sprites"),
          at: z.tuple([range(S.atX), range(S.atY)]).optional().describe("[right, down] from between Cog's feet. Sprites and rects stand on it"),
          every: range(S.every).optional().describe("Repeat across the view, this far apart"),
          scatter: z.number().int().min(1).max(S.scatter).optional().describe("Or sprinkle about this many over each 100 by 100 pixels, no lower than at. Small things only"),
          drift: z.tuple([range(S.drift), range(S.drift)]).optional().describe("Pixels per second, [right, down], coming back round. Scattered stars drifting down make Cog seem to fly up"),
          sway: z.tuple([range(S.sway), range(S.sway), range(S.swaySeconds)]).optional().describe("Rock [right, down] over this many seconds"),
          twinkle: range(S.twinkle).optional().describe("Blink off briefly once in this many seconds"),
          place: z.enum(["back", "floor", "front"]).optional().describe("Behind the floor (default), on it behind Cog, or in front of Cog"),
        })).max(S.layers),
        keep: z.boolean().optional().describe("false shows it without saving, to try it out"),
        play: z.boolean().optional().describe("false saves it without showing it, to use later"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async (scene) => {
      const r = await call("/api/paint", scene);
      if (r.error !== undefined) return text(r.error, true);
      return text(`${scene.keep === false ? "Not saved." : `Saved "${scene.name}".`} ${scene.play === false ? "Not shown yet." : outcome(r.windows)}`);
    },
  );

  server.registerTool(
    "cog_forget",
    {
      title: "Forget a movement or scene",
      description: "Delete a movement or scene Cog has learned. Built-in ones can't be removed.",
      inputSchema: z.strictObject({ name: z.string().regex(NAME), kind: z.enum(["movement", "scene"]).optional().describe("movement if left out") }),
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async ({ name, kind }) => {
      const r = await call("/api/forget", { name, kind });
      return r.error !== undefined ? text(r.error, true) : text(`Forgot "${name}".`);
    },
  );

  server.registerTool(
    "cog_status",
    {
      title: "Check on Cog",
      description: "Is Cog on screen, what mood is it in, is it asleep or muted, what job is it on, and which movements and scenes does it know?",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const r = await call("/api/status");
      if (r.error !== undefined) return text(r.error, true);
      const windows = r.windows.length ? JSON.stringify(r.windows) : `No Cog window is open. The user can open ${COG}`;
      const list = (items: object[]) => (items.length ? JSON.stringify(items) : "none yet");
      return text([
        windows,
        `Job: ${r.work ? `${r.work.task}, ${r.work.seconds}s so far` : "none"}`,
        `Learned movements: ${list(r.learned)}`,
        `Scenes besides desk: ${list(r.scenes)}`,
        ...(r.problem ? [`Problem: ${r.problem}`] : []),
      ].join("\n"));
    },
  );
  return server;
});
