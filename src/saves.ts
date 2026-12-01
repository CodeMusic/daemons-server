// C-711 (the user, 2026-12-01: "it should link to the hub as well, allowing it to also act as a game [save] manager where
// you can go back to a game save if something in sync [goes wrong] ... also ask to back up your saves as well"): GAME
// SAVES. Once its owner says yes (the dashboard asks first), the host copies the hub's trail of saves (the companion's
// C-364: every save that moved, by SHA-1) into a folder of its own, so the household's saves outlive the hub. From the
// dashboard: GO BACK to one (the hub writes it as the game's save and keeps the going back in its trail), keep one on
// this computer as a file, or GIVE BACK to the hub a save it no longer holds. Only the hub's own routes are used, with
// the key this host paired with. Every word DRAFT.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync, inflateSync } from "node:zlib";

export type SaveEvent = { id: number; at: string; kind: string; from: string; sha1: string; game: string; name: string; playTime: string; note: string };
export type Kept = SaveEvent & { held: boolean; atHub: boolean };

export const KEEP = 2000;                    // events remembered here: more than the hub's 400, so what it prunes stays
export const EACH = 40;                      // saves fetched in one pass, so a first backup does not flood the hub
const sha1 = (b: Uint8Array) => createHash("sha1").update(b).digest("hex");
const keyOf = (e: SaveEvent) => `${e.id}|${e.sha1}`;
const SHA = /^[0-9a-f]{40}$/;

export type HubLink = { url: () => string; key: () => string };

export class SaveKeeper {
  events: SaveEvent[] = [];                   // newest first: everything the hub's trail has said, merged
  atHub = new Set<string>();                  // what the hub's trail held at the last look
  lastSync = 0; lastError = ""; busy = false;
  readonly dir: string;
  private hub: HubLink;
  private fetcher: typeof fetch;

  constructor(dir: string, hub: HubLink, fetcher: typeof fetch = fetch) {
    this.dir = dir; this.hub = hub; this.fetcher = fetcher;
    try { this.events = JSON.parse(readFileSync(join(dir, "trail.json"), "utf8")); } catch { this.events = []; }
  }
  private auth() { return { authorization: `Bearer ${this.hub.key()}` }; }
  private blob(sha: string) { return join(this.dir, `${sha}.sav.z`); }
  held(sha: string) { return SHA.test(sha) && existsSync(this.blob(sha)); }
  bytes(sha: string): Uint8Array | null {
    if (!this.held(sha)) return null;
    try { return new Uint8Array(inflateSync(readFileSync(this.blob(sha)))); } catch { return null; }
  }
  find(id: number, sha: string) { return this.events.find((e) => e.id === id && e.sha1 === sha) ?? null; }
  private writeIndex() {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    writeFileSync(join(this.dir, "trail.json.tmp"), JSON.stringify(this.events));
    renameSync(join(this.dir, "trail.json.tmp"), join(this.dir, "trail.json"));
  }
  /** how many saves are kept here, and their size on disk */
  usage() {
    let files = 0, bytes = 0;
    try { for (const f of readdirSync(this.dir)) if (f.endsWith(".sav.z")) { files++; bytes += statSync(join(this.dir, f)).size; } } catch { /* none yet */ }
    return { files, bytes };
  }
  list(): Kept[] { return this.events.map((e) => ({ ...e, held: this.held(e.sha1), atHub: this.atHub.has(keyOf(e)) })); }

  /** one pass: the hub's trail read and merged, and the saves not yet here fetched (EACH at most), each checked by SHA-1 */
  async sync(): Promise<void> {
    if (this.busy || !this.hub.key()) return;
    this.busy = true;
    try {
      const r = await this.fetcher(`${this.hub.url()}/api/saves/history`, { headers: this.auth(), signal: AbortSignal.timeout(20_000) });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok || !Array.isArray(j.trail)) throw new Error(j.error || `the hub did not give its saves (${r.status})`);
      const trail: SaveEvent[] = j.trail.filter((e: any) => e && typeof e.id === "number" && SHA.test(String(e.sha1)));
      this.atHub = new Set(trail.map(keyOf));
      const known = new Set(this.events.map(keyOf));
      const fresh = trail.filter((e) => !known.has(keyOf(e)));
      if (fresh.length) {
        this.events = [...fresh, ...this.events].sort((a, b) => (b.at < a.at ? -1 : b.at > a.at ? 1 : b.id - a.id)).slice(0, KEEP);
        this.writeIndex();
      }
      let got = 0;
      const asked = new Set<string>();
      for (const e of this.events) {
        if (got >= EACH) break;
        if (asked.has(e.sha1) || this.held(e.sha1) || !this.atHub.has(keyOf(e))) continue;
        asked.add(e.sha1);
        const f = await this.fetcher(`${this.hub.url()}/api/saves/history/${e.id}`, { headers: this.auth(), signal: AbortSignal.timeout(30_000) });
        if (!f.ok) continue;
        const b = new Uint8Array(await f.arrayBuffer());
        if (sha1(b) !== e.sha1) continue;                  // not what the trail named: never kept
        mkdirSync(this.dir, { recursive: true, mode: 0o700 });
        writeFileSync(`${this.blob(e.sha1)}.writing`, deflateSync(b));
        renameSync(`${this.blob(e.sha1)}.writing`, this.blob(e.sha1));
        got++;
      }
      this.lastSync = Date.now(); this.lastError = "";
    } catch (e) { this.lastError = (e as Error).message; }
    finally { this.busy = false; }
  }

  /** GO BACK: the hub makes this save the game's save again (and keeps the going back in its trail) */
  async back(id: number): Promise<string> {
    const r = await this.fetcher(`${this.hub.url()}/api/saves/history/back`, { method: "POST", signal: AbortSignal.timeout(20_000),
      headers: { ...this.auth(), "content-type": "application/json" }, body: JSON.stringify({ id }) });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `the hub did not go back (${r.status})`);
    void this.sync();
    return String(j.wrote ?? "");
  }
  /** GIVE BACK: a save the hub no longer holds, kept there again by name (its trail records it as kept) */
  async give(sha: string, label: string): Promise<void> {
    const b = this.bytes(sha);
    if (!b) throw new Error("that save is not kept on this computer");
    const r = await this.fetcher(`${this.hub.url()}/api/saves/keep`, { method: "POST", signal: AbortSignal.timeout(30_000),
      headers: { ...this.auth(), "content-type": "application/json" }, body: JSON.stringify({ b64: Buffer.from(b).toString("base64"), label: label.slice(0, 60) }) });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `the hub did not take it (${r.status})`);
    void this.sync();
  }
}

/** a file name for a save kept on this computer: its trainer, its play time and its day */
export function fileName(e: SaveEvent): string {
  const safe = (s: string) => s.replace(/[^A-Za-z0-9 ._-]/g, "").trim();
  return `${safe(e.name) || "save"} ${safe(e.playTime.replace(":", "h"))} ${e.at.slice(0, 10)}.sav`.replace(/\s+/g, " ");
}
