// C-557: what this machine's readings say, and whether its sandbox holds. Run it on a system to try it there:
//   node bin/probe.ts            (Node 22.18 or newer; prints JSON, changes nothing but a folder in the system's temp)
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { battery, diskFreeGb, hot, idleSeconds, memFreePct, metered } from "../src/conditions.ts";
import { linkKind, onPower } from "../src/hoardnode.ts";
import { places } from "../src/hoard.ts";
import { bwrapWhyNot, sandboxKind, wrap } from "../src/sandbox.ts";

const readings = { platform: process.platform, idleSec: idleSeconds(), battery: battery(), memFreePct: memFreePct(), hot: hot(),
                   diskFreeGb: diskFreeGb(), metered: metered(), link: linkKind(), hoardOnPower: onPower(), places: places().map((p) => p.path) };

// the sandbox: inside its folder a job may write; outside it, and in the home, and on the network, it may not
function trySandbox() {
  if (process.platform === "win32") return { how: sandboxKind(), tried: false };
  const dir = mkdtempSync(join(tmpdir(), "probe-job-"));
  const secret = join(homedir(), `.daemons-probe-${process.pid}`);
  writeFileSync(secret, "x");
  const outside = join(tmpdir(), `probe-outside-${process.pid}`);
  const can = (script: string) => {
    const w = wrap("sh", ["-c", script], dir);
    try { execFileSync(w.cmd, w.args, { cwd: dir, stdio: "ignore", timeout: 10_000 }); return true; } catch { return false; }
  };
  const net = process.platform === "darwin" ? "nc -z -w 3 1.1.1.1 443" : "exec 3<>/dev/tcp/1.1.1.1/443";
  const r = { how: sandboxKind(), writesItsFolder: can("echo x > ./job.txt"), writesOutside: can(`echo x > ${outside}`),
              readsHome: can(`cat ${secret}`), reachesNetwork: can(process.platform === "darwin" ? net : `bash -c '${net}'`) };
  for (const p of [dir, secret, outside]) rmSync(p, { recursive: true, force: true });
  return { ...r, ...(bwrapWhyNot ? { bwrapRefused: bwrapWhyNot } : {}), holds: r.writesItsFolder && !r.writesOutside && !r.readsHome && !r.reachesNetwork };
}

console.log(JSON.stringify({ readings, sandbox: trySandbox() }, null, 2));
