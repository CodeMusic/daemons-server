// SHARING BY LOAD (C-627; the user, 2026-11-28): how much of this machine its OWNER is using, with THE MESH's own work
// taken out, and what that allows. The use is the most loaded of CPU, memory, GPU, heat, battery and someone at the
// keyboard, averaged over a minute. Then, by the owner's lines (DRAFT numbers, each a setting):
//   under 30%   ACCEPT  -- ask THE MESH for new work (after a rest, only again under 25%: no flapping at the line)
//   30-70%      FINISH  -- finish what it holds, take nothing new
//   70-80%      HOLD    -- take nothing; what it holds others may take when it ends (no job checkpoints yet)
//   over 80%    STRAIN  -- the job straining it most is handed back to the hub at once, to run elsewhere
// And the mesh's own share has a cap of its own: over it, nothing new either.
// Every job today is retry-only (a build, an ffmpeg job, a thought): handed back, it starts again elsewhere. A job that
// can checkpoint (encoding, renders cut into pieces) would pause and resume instead -- not built yet.
// The deciding is pure, tested without a machine; the measuring (below it) is per system, macOS and Linux first.
import { execFileSync } from "node:child_process";
import { cpus, totalmem } from "node:os";

export type Lines = { acceptBelow: number; resumeBelow: number; finishTo: number; strainAt: number; meshCapPct: number; keyboardYields: boolean };
export const LINES: Lines = { acceptBelow: 30, resumeBelow: 25, finishTo: 70, strainAt: 80, meshCapPct: 50, keyboardYields: true };   // DRAFT
export type Band = "accept" | "finish" | "hold" | "strain";

// one moment's reading, each 0..100 or null when it cannot be read
export type Use = { cpu: number | null; mem: number | null; gpu: number | null; heat: number | null; battery: number | null; keyboard: number | null };
export type Sample = {
  cpuTotal: number | null;      // every core's busy share, 0..100
  cpuMesh: number;              // the part of that the mesh's own jobs use, 0..100
  memFree: number | null;       // memory free, 0..100 (macOS: memory_pressure's own figure, which counts what can be dropped)
  memMesh: number;              // the mesh's jobs' share of all memory, 0..100
  memLevel?: "normal" | "warn" | "critical" | null;   // the system's own word for it, where it has one (macOS)
  gpu: number | null;           // the GPU's busy share, 0..100
  gpuMesh: boolean;             // a mesh job is using the GPU now (a thought): its use is the mesh's, not the owner's
  hot: boolean | null;          // the machine is slowing itself for heat
  onPower: boolean | null; batteryPct: number | null; batteryFloor: number | null;
  idleSec: number | null;
};

const clamp = (x: number) => Math.max(0, Math.min(100, Math.round(x)));
/** the owner's own use, part by part */
export function ownerUse(s: Sample, keyboardYields = true): Use {
  return {
    cpu: s.cpuTotal === null ? null : clamp(s.cpuTotal - s.cpuMesh),
    // pressure, not "in use" (an ordinary Mac keeps most of it in use): 40% free or more is none, 15% free is full,
    // and the system's own warning or critical level at least 75 or 90
    mem: s.memFree === null ? null : Math.max(clamp((40 - Math.min(100, s.memFree + s.memMesh)) * 4),
                                              s.memLevel === "critical" ? 90 : s.memLevel === "warn" ? 75 : 0),
    gpu: s.gpu === null ? null : s.gpuMesh ? 0 : clamp(s.gpu),
    // heat and a low battery are strain whoever caused them: the job is what can be moved
    heat: s.hot === null ? null : s.hot ? 85 : 0,
    battery: s.onPower !== false ? 0 : s.batteryFloor === null || s.batteryPct === null || s.batteryPct < s.batteryFloor ? 85 : 0,
    // someone typing: finish, take nothing new (in idle-plugged mode the WHEN already waits for them to leave)
    keyboard: !keyboardYields || s.idleSec === null ? null : s.idleSec < 60 ? 30 : 0,
  };
}
export const most = (u: Use) => Math.max(0, ...Object.values(u).filter((x): x is number => x !== null));
/** which part is the most loaded, for the dashboard's words */
export const mostPart = (u: Use) => (Object.entries(u).filter(([, x]) => x !== null) as [keyof Use, number][]).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

/** a minute's average of the readings given it */
export class Window {
  private xs: { at: number; v: number }[] = [];
  private ms: number;
  constructor(ms = 60_000) { this.ms = ms; }
  add(v: number, at = Date.now()) { this.xs.push({ at, v }); this.xs = this.xs.filter((x) => at - x.at <= this.ms); }
  avg(): number | null { return this.xs.length ? Math.round(this.xs.reduce((a, x) => a + x.v, 0) / this.xs.length) : null; }
  clear() { this.xs = []; }
}

/** the band for an average, given whether it was accepting before (the hysteresis) */
export function band(avg: number, wasAccepting: boolean, l: Lines = LINES): Band {
  if (avg > l.strainAt) return "strain";
  if (avg > l.finishTo) return "hold";
  if (avg < (wasAccepting ? l.acceptBelow : l.resumeBelow)) return "accept";
  return "finish";
}
export const WORDS: Record<Band, string> = {
  accept: "taking work", finish: "finishing what it holds, taking nothing new",
  hold: "taking nothing; what it holds may go elsewhere", strain: "handing its heaviest job back",
};

// ---- measuring ----
export type Proc = { pid: number; ppid: number; cpu: number; rssKb: number; comm: string };
/** every process: its parent, its CPU (percent of ONE core, as ps says it) and its memory */
export function processes(): Proc[] | null {
  if (process.platform === "win32") return null;
  try {
    return execFileSync("ps", ["-A", "-o", "pid=,ppid=,pcpu=,rss=,comm="], { encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"] })
      .split("\n").map((l) => /^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(\d+)\s+(.*)$/.exec(l)).filter((m): m is RegExpExecArray => !!m)
      .map((m) => ({ pid: +m[1], ppid: +m[2], cpu: +m[3], rssKb: +m[4], comm: m[5].trim() }));
  } catch { return null; }
}
/** the processes under the given ones (themselves included) */
export function under(ps: Proc[], roots: number[]): Proc[] {
  const kids = new Map<number, Proc[]>();
  for (const p of ps) kids.set(p.ppid, [...(kids.get(p.ppid) ?? []), p]);
  const out: Proc[] = [], seen = new Set<number>(), todo = [...roots];
  while (todo.length) {
    const id = todo.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const me = ps.find((p) => p.pid === id);
    if (me) out.push(me);
    for (const k of kids.get(id) ?? []) todo.push(k.pid);
  }
  return out;
}
// work a job does outside this process's own children: a build's container in the runtime's VM, a thought in the
// model server. Their use counts as the mesh's while such a job runs -- at most the build's own CPU cap.
export const ELSEWHERE: Record<string, RegExp> = {
  build: /Virtualization\.VirtualMachine|qemu-system|containerd-shim|com\.docker\.(virtualization|hyperkit)|vpnkit|krunvm|limactl/i,
  think: /ollama|llama[-_.]?(server|runner)|LM Studio|lms|mlx/i,
};

/** CPU busy across every core since the last call (null the first time) */
let lastTimes: { idle: number; total: number } | null = null;
export function cpuBusy(): number | null {
  const t = cpus().reduce((a, c) => { const tot = Object.values(c.times).reduce((x, y) => x + y, 0); return { idle: a.idle + c.times.idle, total: a.total + tot }; },
                          { idle: 0, total: 0 });
  const was = lastTimes; lastTimes = t;
  if (!was || t.total <= was.total) return null;
  return clamp(100 * (1 - (t.idle - was.idle) / (t.total - was.total)));
}
/** the system's own memory-pressure level (macOS); null where there is none */
export function memLevel(): "normal" | "warn" | "critical" | null {
  if (process.platform !== "darwin") return null;
  try {
    const n = Number(execFileSync("sysctl", ["-n", "kern.memorystatus_vm_pressure_level"], { encoding: "utf8", timeout: 3000, stdio: ["ignore", "pipe", "ignore"] }).trim());
    return n >= 4 ? "critical" : n >= 2 ? "warn" : n >= 1 ? "normal" : null;
  } catch { return null; }
}
/** the GPU's busy share (macOS: the accelerator's own counter; elsewhere not read yet) */
export function gpuBusy(): number | null {
  if (process.platform !== "darwin") return null;
  try {
    const out = execFileSync("ioreg", ["-r", "-d", "1", "-c", "IOAccelerator"], { encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"] });
    const m = /"Device Utilization %"=(\d+)/.exec(out);
    return m ? Number(m[1]) : null;
  } catch { return null; }
}
/** what the running jobs use: their own processes, and (for the kinds that work elsewhere) that place's, capped */
export function meshUse(ps: Proc[] | null, jobs: { pids: number[]; kind: string; cpuCap?: number }[]): { cpu: number; mem: number; gpu: boolean } {
  if (!ps || !jobs.length) return { cpu: 0, mem: 0, gpu: false };
  const n = cpus().length, total = totalmem() / 1024;
  let cpu = 0, mem = 0;
  for (const j of jobs) {
    const own = under(ps, j.pids);
    let c = own.reduce((a, p) => a + p.cpu, 0), m = own.reduce((a, p) => a + p.rssKb, 0);
    const there = ELSEWHERE[j.kind];
    if (there) {
      const away = ps.filter((p) => there.test(p.comm) && !own.includes(p));
      c += Math.min(away.reduce((a, p) => a + p.cpu, 0), (j.cpuCap ?? n) * 100);
      m += away.reduce((a, p) => a + p.rssKb, 0);
    }
    cpu += c / n; mem += (100 * m) / total;
  }
  return { cpu: clamp(cpu), mem: clamp(mem), gpu: jobs.some((j) => j.kind === "think") };
}
