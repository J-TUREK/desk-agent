import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, powerMonitor, screen, shell, Tray, type Rectangle } from "electron";
import type { Point, Zone } from "../src/desk/bridge.ts";
import { serve } from "./serve.ts";

/**
 * The desktop app. Two windows: the character, always on top in a small see-through window, and
 * his brain, which opens behind him and grows out of wherever he is.
 */
const PORT = Number(process.env.COG_PORT ?? 5211), HOME = `http://127.0.0.1:${PORT}`;
const SIZE = { width: 300, height: 380 };
/** The middle of the character in his window, as set in corner.css. */
const HEART: Point = { x: SIZE.width / 2, y: SIZE.height - 130 };
const MAC = process.platform === "darwin";

const root = app.getAppPath();
/** Run from the project, everything stays in data/local. Installed, it goes in this user's own app folder. */
const own = process.env.COG_DATA ?? (app.isPackaged ? join(app.getPath("userData"), "brain") : join(root, "data", "local"));
const settingsFile = join(app.getPath("userData"), "window.json");

let corner: BrowserWindow, brain: BrowserWindow | undefined, tray: Tray;
let opened = false, shown = true;
/** Where he was before the brain opened and he moved to its corner. */
let before: Rectangle | undefined;
let zones: Zone[] = [];

const load = (): Partial<Point & { sound: boolean }> => { try { return JSON.parse(readFileSync(settingsFile, "utf8")) as Point; } catch { return {}; } };
let settings = load();
const save = (s: typeof settings) => { settings = { ...settings, ...s }; try { writeFileSync(settingsFile, JSON.stringify(settings)); } catch { /* He'll just start in the corner next time. */ } };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Keep him on a screen, whatever was unplugged since. */
function within(p: Point): Rectangle {
  const { workArea: w } = screen.getDisplayNearestPoint({ x: Math.round(p.x + HEART.x), y: Math.round(p.y + HEART.y) });
  // Only he has to fit: his window may hang over the edge, since the rest of it is empty.
  return { ...SIZE, x: Math.round(clamp(p.x, w.x - 40, w.x + w.width - SIZE.width + 40)), y: Math.round(clamp(p.y, w.y - 140, w.y + w.height - SIZE.height)) };
}
const cornerOf = (w: Rectangle): Point => ({ x: w.x + w.width - SIZE.width, y: w.y + w.height - SIZE.height });

const shared = { preload: join(import.meta.dirname, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false };
const glass = { frame: false, transparent: true, hasShadow: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, show: false, title: "Cog" } as const;

function openCorner(): void {
  const start = within(settings.x === undefined ? cornerOf(screen.getPrimaryDisplay().workArea) : { x: settings.x, y: settings.y! });
  corner = new BrowserWindow({ ...glass, ...start, alwaysOnTop: true, skipTaskbar: true, focusable: true, acceptFirstMouse: true, webPreferences: { ...shared, backgroundThrottling: false, autoplayPolicy: "no-user-gesture-required" } });
  corner.setAlwaysOnTop(true, "floating");
  corner.setIgnoreMouseEvents(true);
  if (MAC) corner.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  corner.once("ready-to-show", () => {
    if (shown) corner.showInactive();
    // macOS pulls a new window fully onto the screen, but he may have been left peeking over the edge.
    corner.setBounds(start);
  });
  void corner.loadURL(`${HOME}/corner.html`);
}

function openBrain(): void {
  if (opened) return;
  opened = true;
  const { workArea } = screen.getDisplayMatching(corner.getBounds());
  const start = (w: BrowserWindow) => {
    const at = corner.getBounds();
    before = at;
    w.setBounds(workArea);
    w.show();
    corner.moveTop();
    w.webContents.send("open", { x: at.x + HEART.x - workArea.x, y: at.y + HEART.y - workArea.y });
    glide(cornerOf(workArea));
    refreshTray();
  };
  if (brain) return start(brain);
  const w = brain = new BrowserWindow({ ...glass, ...workArea, title: "Brain", webPreferences: shared });
  w.on("closed", () => { brain = undefined; opened = false; if (before) glide(before); before = undefined; refreshTray(); });
  w.webContents.once("did-finish-load", () => start(w));
  void w.loadURL(`${HOME}/brain.html`);
}
function closeBrain(): void {
  if (!opened || !brain) return;
  opened = false;
  const at = before ?? corner.getBounds(), w = brain.getBounds();
  brain.webContents.send("close", { x: at.x + HEART.x - w.x, y: at.y + HEART.y - w.y });
  glide(at);
  before = undefined;
  refreshTray();
}
const toggle = () => (opened ? closeBrain() : openBrain());

/** Move him smoothly to a new place. */
let gliding: NodeJS.Timeout | undefined;
function glide(to: Point): void {
  clearInterval(gliding);
  const from = corner.getBounds(), began = Date.now();
  if (Math.hypot(to.x - from.x, to.y - from.y) < 2) return;
  gliding = setInterval(() => {
    const t = Math.min(1, (Date.now() - began) / 420), e = t * t * (3 - 2 * t);
    corner.setBounds({ ...SIZE, x: Math.round(from.x + (to.x - from.x) * e), y: Math.round(from.y + (to.y - from.y) * e) });
    if (t === 1) clearInterval(gliding);
  }, 16);
}

// ---- the mouse ----
let drag: { x: number; y: number } | undefined, last: Point = { x: 0, y: 0 }, ignoring = true, moved = 0;
/** Pages can't see the mouse outside their own window, so the app watches for them. */
function watch(): void {
  if (corner.isDestroyed() || !corner.isVisible()) return;
  const m = screen.getCursorScreenPoint();
  if (drag) corner.setBounds(within({ x: m.x - drag.x, y: m.y - drag.y }));
  const at = corner.getBounds(), p = { x: m.x - at.x, y: m.y - at.y };
  const on = !!drag || zones.some((z) => ("r" in z ? Math.hypot(p.x - z.x, p.y - z.y) < z.r : p.x > z.x && p.x < z.x + z.w && p.y > z.y && p.y < z.y + z.h));
  if (on === ignoring) { ignoring = !on; corner.setIgnoreMouseEvents(ignoring); }
  if (p.x !== last.x || p.y !== last.y) { last = p; moved = Date.now(); corner.webContents.send("cursor", p); }
}

ipcMain.on("toggle", toggle);
ipcMain.on("zones", (_, z: Zone[]) => { zones = z; });
ipcMain.on("drag", (_, on: boolean) => {
  const m = screen.getCursorScreenPoint(), at = corner.getBounds();
  drag = on ? { x: m.x - at.x, y: m.y - at.y } : undefined;
  if (on) return;
  // Wherever he's put down is where he lives from now on.
  if (opened) before = at;
  save({ x: at.x, y: at.y });
});
ipcMain.on("closed", () => { if (!opened) brain?.hide(); });

// ---- the menu ----
/** A ring and two eyes, drawn here so the icon needs no file. */
function icon(): Electron.NativeImage {
  const n = 36, px = Buffer.alloc(n * n * 4), shade = MAC ? 0 : 226;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x - 17.5, v = y - 17.5, ring = 1.8 - Math.abs(Math.hypot(u, v) - 14.5), eyes = 2.4 - Math.hypot(Math.abs(u) - 5, Math.max(0, Math.abs(v) - 2));
    const a = Math.round(clamp(Math.max(ring, eyes), 0, 1) * 255), i = (y * n + x) * 4;
    px.fill(Math.round((shade * a) / 255), i, i + 3);
    px[i + 3] = a;
  }
  const image = nativeImage.createFromBitmap(px, { width: n, height: n, scaleFactor: 2 });
  if (MAC) image.setTemplateImage(true);
  return image;
}
function refreshTray(): void {
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: opened ? "Close the brain" : "Open the brain", click: toggle },
    { label: "Show the character", type: "checkbox", checked: shown, click: () => { shown = !shown; if (shown) corner.showInactive(); else corner.hide(); refreshTray(); } },
    { label: "Back to the corner", click: () => { const to = cornerOf(screen.getPrimaryDisplay().workArea); save(to); if (!opened) glide(to); else before = { ...SIZE, ...to }; } },
    { type: "separator" },
    { label: "Sounds", type: "checkbox", checked: !!settings.sound, click: () => { save({ sound: !settings.sound }); setSound(); refreshTray(); } },
    { label: "Open when I log in", type: "checkbox", visible: app.isPackaged, checked: app.getLoginItemSettings().openAtLogin, click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked }) },
    { label: "Show where my data is kept", click: () => { const file = join(own, "brain.json"); if (existsSync(file)) shell.showItemInFolder(file); else void shell.openPath(own); } },
    { type: "separator" },
    { label: "Quit", click: () => app.quit() },
  ]));
}
const setSound = () => void corner.webContents.executeJavaScript(`localStorage.setItem("cog.desk.sound", ${settings.sound ? '"on"' : '"off"'}); dispatchEvent(new Event("storage"))`);

// ---- starting ----
async function ready(): Promise<void> {
  if (MAC) app.dock?.hide();
  try {
    await serve(PORT, join(root, "dist"), join(root, "data"), own);
  } catch (e) {
    // While working on the project, `npm run dev` may already be answering. Then this is just its window.
    const there = await fetch(`${HOME}/api/brain`).then((r) => r.ok, () => false);
    if (!there) {
      dialog.showErrorBox("Cog can't start", (e as NodeJS.ErrnoException).code === "EADDRINUSE" ? `Another program is using ${HOME}. Close it, then open Cog again.` : String(e));
      app.quit();
      return;
    }
  }
  openCorner();
  tray = new Tray(icon());
  tray.setToolTip("Cog");
  if (!MAC) tray.on("click", toggle);
  refreshTray();
  corner.webContents.once("did-finish-load", setSound);
  // Look often while the mouse is moving, and only now and then while it's still.
  const look = () => { watch(); setTimeout(look, drag || Date.now() - moved < 1500 ? 33 : 100); };
  look();

  const calm = () => corner.webContents.send("calm", powerMonitor.isOnBatteryPower());
  corner.webContents.on("did-finish-load", calm);
  powerMonitor.on("on-battery", calm);
  powerMonitor.on("on-ac", calm);
  // Nobody can see him while the screen is locked.
  powerMonitor.on("lock-screen", () => corner.hide());
  powerMonitor.on("unlock-screen", () => { if (shown) corner.showInactive(); });
  const settle = () => { if (opened) brain?.close(); corner.setBounds(within(corner.getBounds())); };
  screen.on("display-removed", settle);
  screen.on("display-metrics-changed", (_, __, changed) => { if (changed.includes("workArea") && !opened) corner.setBounds(within(corner.getBounds())); });
}

// Neither window ever goes anywhere but this app's own pages, or asks for the camera and the like.
app.on("web-contents-created", (_, c) => {
  c.setWindowOpenHandler(() => ({ action: "deny" }));
  c.on("will-navigate", (e, url) => { if (new URL(url).origin !== HOME) e.preventDefault(); });
  c.session.setPermissionRequestHandler((_c, _p, answer) => answer(false));
});
if (app.requestSingleInstanceLock()) {
  app.on("second-instance", () => { if (corner) openBrain(); });
  // Closing the brain leaves the character where he is.
  app.on("window-all-closed", () => {});
  void app.whenReady().then(ready);
} else app.quit();
