// C-627: a job offered elsewhere while its owner is busy, and one handed back, as the hub hears them
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { MeshWorker } from "../src/mesh.ts";

async function hub(answer: (path: string) => { status: number; body: unknown }) {
  const heard: { path: string; body: any }[] = [];
  const s = createServer((req, res) => {
    let b = "";
    req.on("data", (c) => (b += c)).on("end", () => {
      heard.push({ path: req.url!, body: JSON.parse(b || "{}") });
      const a = answer(req.url!);
      res.writeHead(a.status, { "content-type": "application/json" }).end(JSON.stringify(a.body));
    });
  });
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  return { heard, worker: new MeshWorker(() => url, () => "k", () => "me", () => "me"), close: () => { s.closeAllConnections(); s.close(); } };
}

test("a job is offered by its id, and an older hub that does not know the question means no", async () => {
  const yes = await hub(() => ({ status: 200, body: { elsewhere: true } })), old = await hub(() => ({ status: 404, body: {} }));
  try {
    assert.equal(await yes.worker.offer("j1"), true);
    assert.deepEqual(yes.heard, [{ path: "/api/mesh/offer", body: { id: "j1", node: "me" } }]);
    assert.equal(await old.worker.offer("j1"), false);
  } finally { yes.close(); old.close(); }
});
test("a thought handed back stops at once and says so to the hub", async () => {
  const h = await hub(() => ({ status: 200, body: { ok: true } }));
  try {
    h.worker.thinker = () => new Promise(() => {});
    const w = h.worker.work({ id: "t1", kind: "think", title: "a thought", args: [], inputs: {}, outputs: {} });
    assert.equal(h.worker.handBack("t1", "its owner's use reached 90%"), true);
    await w;
    const d = h.heard.find((x) => x.path === "/api/mesh/done")!.body;
    assert.equal(d.ok, false); assert.equal(d.handedBack, true);
    assert.equal(h.worker.holds, 0); assert.equal(h.worker.running.size, 0);
  } finally { h.close(); }
});
