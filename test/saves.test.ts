// C-711: GAME SAVES -- the hub's trail kept here, each save checked by its SHA-1; going back and giving back through the
// hub's own routes. A stand-in hub (a fetch of our own), synthetic saves, a temporary folder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SaveKeeper, fileName, type SaveEvent } from "../src/saves.ts";

const save = (n: number) => new Uint8Array(0x20000).fill(n);
const sha = (b: Uint8Array) => createHash("sha1").update(b).digest("hex");
const ev = (id: number, n: number, kind = "game"): SaveEvent =>
  ({ id, at: `2026-12-01T10:0${id}:00.000Z`, kind, from: "phone", sha1: sha(save(n)), game: "ROVER/1/2", name: "ROVER", playTime: `1:0${id}`, note: "" });

function hub(trail: SaveEvent[], bytes: Map<number, Uint8Array>) {
  const calls: string[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    calls.push(`${init?.method ?? "GET"} ${path}`);
    assert.equal((init?.headers as Record<string, string>).authorization, "Bearer k");
    if (path === "/api/saves/history") return Response.json({ trail });
    const one = /^\/api\/saves\/history\/(\d+)$/.exec(path);
    if (one) { const b = bytes.get(Number(one[1])); return b ? new Response(b) : Response.json({ error: "no" }, { status: 404 }); }
    if (path === "/api/saves/history/back") return Response.json({ wrote: "mirror" });
    if (path === "/api/saves/keep") return Response.json({ id: "x" });
    return Response.json({ error: "no such page" }, { status: 404 });
  }) as typeof fetch;
  return { f, calls };
}

test("keeps every save of the trail, once each, and only what its SHA-1 names", async () => {
  const dir = mkdtempSync(join(tmpdir(), "saves-"));
  const trail = [ev(3, 1, "sync"), ev(2, 2), ev(1, 1)];
  const bytes = new Map([[1, save(1)], [2, save(9)], [3, save(1)]]);       // #2 is not what the trail says
  const { f, calls } = hub(trail, bytes);
  const k = new SaveKeeper(dir, { url: () => "http://hub", key: () => "k" }, f);
  await k.sync();
  assert.equal(k.lastError, "");
  assert.equal(k.usage().files, 1);                                          // save 1 once; #2 refused
  assert.equal(calls.filter((c) => c.startsWith("GET /api/saves/history/")).length, 2);
  assert.deepEqual(k.list().map((e) => [e.id, e.held, e.atHub]), [[3, true, true], [2, false, true], [1, true, true]]);
  assert.deepEqual(k.bytes(trail[0].sha1), save(1));
  // a fresh keeper reads what was kept; the hub letting #1 go leaves it here, to give back
  const again = new SaveKeeper(dir, { url: () => "http://hub", key: () => "k" }, hub([ev(3, 1, "sync")], bytes).f);
  await again.sync();
  assert.deepEqual(again.list().map((e) => [e.id, e.atHub]), [[3, true], [2, false], [1, false]]);
});

test("goes back and gives back through the hub", async () => {
  const dir = mkdtempSync(join(tmpdir(), "saves-"));
  const { f, calls } = hub([ev(1, 4)], new Map([[1, save(4)]]));
  const k = new SaveKeeper(dir, { url: () => "http://hub", key: () => "k" }, f);
  await k.sync();
  assert.equal(await k.back(1), "mirror");
  await k.give(ev(1, 4).sha1, "given back");
  assert.ok(calls.includes("POST /api/saves/history/back") && calls.includes("POST /api/saves/keep"));
  await assert.rejects(k.give("0".repeat(40), "x"), /not kept/);
});

test("does nothing unpaired, and names a file by its trainer and day", async () => {
  const k = new SaveKeeper(mkdtempSync(join(tmpdir(), "saves-")), { url: () => "http://hub", key: () => "" }, (() => { throw new Error("called"); }) as unknown as typeof fetch);
  await k.sync();
  assert.equal(k.lastError, "");
  assert.equal(fileName(ev(1, 1)), "ROVER 1h01 2026-12-01.sav");
});
