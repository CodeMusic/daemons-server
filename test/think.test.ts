import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { AWAY, think, measure, readsFor, readsOf } from "../src/think.ts";

test("a thought through a local OpenAI-shaped model; its own thinking taken out", async () => {
  let asked: any = null;
  const s = createServer(async (req, res) => {
    let b = ""; for await (const c of req) b += c;
    asked = JSON.parse(b || "{}");
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: "<think>hm</think> A small hello." } }] }));
  });
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${(s.address() as any).port}/v1`;
  try {
    assert.equal(await think(url, "tiny", "You are a daemon.", "Hello?", 64), "A small hello.");
    assert.deepEqual(asked.messages.map((m: any) => m.role), ["system", "user"]);
    assert.equal(asked.max_tokens, 64);
    assert.equal((await measure(url, "tiny")).ok, true);
  } finally { s.close(); }
});
test("a model that is not there is not offered", async () => {
  const m = await measure("http://127.0.0.1:9/v1", "none");
  assert.equal(m.ok, false);
});

test("C-543: what a model can be given comes from the window its server says, and a small one when it will not say", async () => {
  let said: Record<string, unknown> = {};
  const s = createServer((req, res) => { const a = said[req.url ?? ""]; res.writeHead(a ? 200 : 404, { "content-type": "application/json" }); res.end(JSON.stringify(a ?? {})); });
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${(s.address() as any).port}/v1`;
  try {
    assert.equal(await readsOf(url, "m"), readsFor(4096));
    said = { "/api/ps": { models: [{ name: "other", context_length: 9 }, { name: "m", context_length: 8192 }] } };
    assert.equal(await readsOf(url, "m"), (8192 - 1200) * 3);
    said = { "/api/v0/models": { data: [{ id: "m", loaded_context_length: 131072, max_context_length: 262144 }] } };
    assert.equal(await readsOf(url, "m"), 60_000);
    said = { "/props": { default_generation_settings: { n_ctx: 16384 } } };
    assert.equal(await readsOf(url, "m"), (16384 - 1200) * 3);
  } finally { s.close(); }
});
test("a model only passed on to the cloud is never lent", () => {
  assert.deepEqual(["gpt-oss:120b-cloud", "kimi-k2:cloud", "qwen3:8b", "cloudy"].filter((m) => AWAY.test(m)), ["gpt-oss:120b-cloud", "kimi-k2:cloud"]);
});
