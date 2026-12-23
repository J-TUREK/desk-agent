import { parseCommand, type Command, type WindowState } from "./command";

/** Listens for commands from the local server, and tells it how Cog is doing. */
export class Link {
  private id = crypto.randomUUID();
  private sent = "";
  private open = false;

  constructor(onCommand: (c: Command) => void) {
    // EventSource reconnects by itself if the server restarts.
    const events = new EventSource(`/api/events?id=${this.id}`);
    events.addEventListener("open", () => {
      this.open = true;
      this.sent = "";
    });
    events.addEventListener("error", () => { this.open = false; });
    events.addEventListener("message", (e) => {
      const parsed = parseCommand(JSON.parse(e.data as string));
      if (parsed.ok) onCommand(parsed.command);
    });
  }

  /** Cheap to call every frame: only sends when something changed. */
  report(state: WindowState): void {
    const body = JSON.stringify(state);
    if (!this.open || body === this.sent) return;
    this.sent = body;
    fetch(`/api/state?id=${this.id}`, { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true })
      .catch(() => { this.sent = ""; });
  }
}
