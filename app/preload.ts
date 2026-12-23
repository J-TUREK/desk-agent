import { contextBridge, ipcRenderer } from "electron";
import type { Desk } from "../src/desk/bridge.ts";

// The only things the two pages can ask of the desktop app.
const hear = <T>(name: string) => (f: (v: T) => void) => { ipcRenderer.on(name, (_, v: T) => f(v)); };
const desk: Desk = {
  toggle: () => ipcRenderer.send("toggle"),
  zones: (z) => ipcRenderer.send("zones", z),
  drag: (on) => ipcRenderer.send("drag", on),
  closed: () => ipcRenderer.send("closed"),
  onCursor: hear("cursor"),
  onOpen: hear("open"),
  onClose: hear("close"),
  onCalm: hear("calm"),
};
contextBridge.exposeInMainWorld("desk", desk);
