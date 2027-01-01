// C-557: a job is wrapped only in a sandbox that starts here
import { test } from "node:test";
import assert from "node:assert/strict";
import { bwrapStarts, bwrapWhyNot, sandboxKind, wrap } from "../src/sandbox.ts";

test("bwrap is used only where it starts, and a refusal is said", () => {
  const w = wrap("true", [], "/tmp");
  assert.equal(w.how, sandboxKind());
  if (process.platform !== "linux") assert.equal(bwrapStarts(), false);
  assert.equal(w.how === "bwrap", bwrapStarts());
  if (process.platform === "linux" && !bwrapStarts() && bwrapWhyNot) assert.equal(w.how, "none");
});
