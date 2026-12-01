import { test } from "node:test";
import assert from "node:assert/strict";
import { LINES, Window, band, meshUse, most, mostPart, ownerUse, under, type Proc, type Sample } from "../src/share.ts";
import { apply, defaults, merged } from "../src/config.ts";

const S: Sample = { cpuTotal: 20, cpuMesh: 0, memFree: 70, memMesh: 0, gpu: 0, gpuMesh: false, hot: false,
                    onPower: true, batteryPct: null, batteryFloor: null, idleSec: 600 };

test("the owner's use leaves out the mesh's own", () => {
  assert.equal(ownerUse({ ...S, cpuTotal: 90, cpuMesh: 75 }).cpu, 15);            // busy, but with the mesh's work
  assert.equal(ownerUse({ ...S, memFree: 20, memMesh: 10 }).mem, 40);             // the mesh's memory counts as free
  assert.equal(ownerUse({ ...S, gpu: 95, gpuMesh: true }).gpu, 0);                // a thought on the GPU is the mesh's
  assert.equal(ownerUse({ ...S, gpu: 95 }).gpu, 95);
});
test("memory is pressure, not use: an ordinary Mac is not loaded by it", () => {
  assert.equal(ownerUse({ ...S, memFree: 41 }).mem, 0);                           // a busy server's ordinary day
  assert.equal(ownerUse({ ...S, memFree: 30 }).mem, 40);
  assert.equal(ownerUse({ ...S, memFree: 15 }).mem, 100);
  assert.equal(ownerUse({ ...S, memFree: 50, memLevel: "warn" }).mem, 75);        // the system's own word counts
});
test("heat, a low battery and someone typing", () => {
  assert.equal(most(ownerUse({ ...S, hot: true })), 85);                           // strain: the job is what can move
  assert.equal(most(ownerUse({ ...S, onPower: false, batteryPct: 50, batteryFloor: null })), 85);
  assert.equal(most(ownerUse({ ...S, onPower: false, batteryPct: 50, batteryFloor: 40 })), 20);
  assert.equal(most(ownerUse({ ...S, idleSec: 5 })), 30);                          // finish, take nothing new
  assert.equal(ownerUse({ ...S, idleSec: 5 }, false).keyboard, null);              // unless the owner says it need not yield
  assert.equal(mostPart(ownerUse({ ...S, idleSec: 5 })), "keyboard");
});
test("the bands, with the step down to 25 before taking work again", () => {
  assert.equal(band(10, true), "accept");
  assert.equal(band(29, true), "accept");
  assert.equal(band(29, false), "finish");                                         // was not accepting: needs under 25
  assert.equal(band(24, false), "accept");
  assert.equal(band(50, true), "finish");
  assert.equal(band(70, true), "finish");
  assert.equal(band(75, true), "hold");
  assert.equal(band(81, true), "strain");
  assert.equal(band(81, true, { ...LINES, strainAt: 90 }), "hold");
});
test("a minute's average forgets what is older", () => {
  const w = new Window(60_000);
  w.add(90, 0); w.add(10, 30_000); assert.equal(w.avg(), 50);
  w.add(10, 70_000); assert.equal(w.avg(), 10);
  w.clear(); assert.equal(w.avg(), null);
});
test("a job's processes are counted with everything under them", () => {
  const ps: Proc[] = [{ pid: 1, ppid: 0, cpu: 5, rssKb: 10, comm: "launchd" }, { pid: 10, ppid: 1, cpu: 200, rssKb: 100, comm: "sandbox-exec" },
                      { pid: 11, ppid: 10, cpu: 300, rssKb: 100, comm: "ffmpeg" }, { pid: 20, ppid: 1, cpu: 400, rssKb: 100, comm: "com.apple.Virtualization.VirtualMachine" }];
  assert.deepEqual(under(ps, [10]).map((p) => p.pid).sort(), [10, 11]);
  const f = meshUse(ps, [{ pids: [10], kind: "ffmpeg" }]), b = meshUse(ps, [{ pids: [10], kind: "build", cpuCap: 1 }]);
  assert.ok(b.cpu > f.cpu);                                                        // a build's container counts too
  assert.ok(b.cpu - f.cpu <= Math.ceil(100 / (globalThis.navigator?.hardwareConcurrency ?? 1)) + 1);   // at most its cap of one core
  assert.equal(meshUse(ps, []).cpu, 0);
});
test("the owner's lines: set, checked, kept in order, and given to an older file", () => {
  const p: string[] = [];
  assert.equal(apply(defaults(), { acceptBelow: 40, finishTo: 60 }, p).share.acceptBelow, 40);
  const bad: string[] = [], c = apply(defaults(), { finishTo: 20 }, bad);
  assert.equal(c.share.finishTo, LINES.finishTo); assert.ok(bad.length);
  assert.equal(apply(defaults(), { keyboardYields: false }).share.keyboardYields, false);
  assert.deepEqual(merged({ name: "x" }).share, LINES);
});
