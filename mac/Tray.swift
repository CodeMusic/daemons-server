// C-547: DAEMONS Server's menu-bar item (DRAFT). It holds no state of its own: every few seconds it reads the agent's
// /api/state on 127.0.0.1 and draws a dot -- green working or ready, amber resting, grey not running -- and its menu
// says why, opens the dashboard, and pauses or resumes. Built by bin/daemons-server.sh tray; no Xcode project needed.
// Inside the whole app (bin/package-mac.sh) it is also the installer: Node's runtime and the agent are in its
// Resources, and opening it writes both login agents (again whenever the app has moved), starts the agent and opens
// the dashboard; "Uninstall" takes the login agents away and keeps the settings and ARETE.
import AppKit

let PORT = ProcessInfo.processInfo.environment["DAEMONS_SERVER_PORT"] ?? "4770"
let BASE = URL(string: "http://127.0.0.1:\(PORT)")!

// the whole app: its own Node, its own agent (nil when built by bin/daemons-server.sh for a checkout)
let RES = Bundle.main.resourceURL
let NODE = RES.map { $0.appendingPathComponent("node") }.flatMap { FileManager.default.isExecutableFile(atPath: $0.path) ? $0 : nil }
let SERVER = RES?.appendingPathComponent("server")
let HOME = FileManager.default.homeDirectoryForCurrentUser
let LA = HOME.appendingPathComponent("Library/LaunchAgents")
let AGENT = "ca.codemusic.daemons-server", TRAYL = "ca.codemusic.daemons-server.tray"
let LOG = HOME.appendingPathComponent("Library/Logs/daemons-server.log").path

func xml(_ s: String) -> String { s.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;").replacingOccurrences(of: ">", with: "&gt;") }
func plist(_ label: String, _ args: [String], keepAlive: Bool, cwd: String? = nil) -> String {
  """
  <?xml version="1.0" encoding="UTF-8"?>
  <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
  <plist version="1.0"><dict>
    <key>Label</key><string>\(label)</string>
    <key>ProgramArguments</key><array>\(args.map { "<string>\(xml($0))</string>" }.joined())</array>
    \(cwd.map { "<key>WorkingDirectory</key><string>\(xml($0))</string>" } ?? "")
    <key>RunAtLoad</key><true/>
    <key>KeepAlive</key><\(keepAlive ? "true" : "false")/>
    <key>ThrottleInterval</key><integer>30</integer>
    <key>ProcessType</key><string>\(label == AGENT ? "Background" : "Interactive")</string>
    <key>StandardOutPath</key><string>\(xml(LOG))</string>
    <key>StandardErrorPath</key><string>\(xml(LOG))</string>
  </dict></plist>
  """
}
@discardableResult func launchctl(_ args: [String]) -> Int32 {
  let p = Process(); p.executableURL = URL(fileURLWithPath: "/bin/launchctl"); p.arguments = args
  p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
  try? p.run(); p.waitUntilExit(); return p.terminationStatus
}
let DOMAIN = "gui/\(getuid())"

/// the login agents, written for where the app is now; the agent (re)started only when its plist changed. Returns
/// whether anything was new (the first open, or the app moved).
func installAgents() -> Bool {
  guard let node = NODE, let server = SERVER else { return false }
  try? FileManager.default.createDirectory(at: LA, withIntermediateDirectories: true)
  let agent = plist(AGENT, [node.path, "--disable-warning=ExperimentalWarning", server.appendingPathComponent("src/main.ts").path],
                    keepAlive: true, cwd: server.path)
  let tray = plist(TRAYL, [Bundle.main.executablePath ?? ""], keepAlive: false)
  var changed = false
  for (label, text) in [(AGENT, agent), (TRAYL, tray)] {
    let f = LA.appendingPathComponent("\(label).plist")
    if (try? String(contentsOf: f, encoding: .utf8)) == text { continue }
    try? text.write(to: f, atomically: true, encoding: .utf8)
    changed = true
    // the menu-bar item is this program: it is loaded at the next login, never started twice now
    if label == AGENT { launchctl(["bootout", "\(DOMAIN)/\(label)"]); launchctl(["bootstrap", DOMAIN, f.path]) }
  }
  if launchctl(["print", "\(DOMAIN)/\(AGENT)"]) != 0 { launchctl(["bootstrap", DOMAIN, LA.appendingPathComponent("\(AGENT).plist").path]) }
  return changed
}
func uninstallAgents() {
  for label in [AGENT, TRAYL] {
    if label == AGENT { launchctl(["bootout", "\(DOMAIN)/\(label)"]) }
    try? FileManager.default.removeItem(at: LA.appendingPathComponent("\(label).plist"))
  }
}

final class Tray: NSObject, NSApplicationDelegate {
  let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
  let menu = NSMenu()
  let line1 = NSMenuItem(title: "DAEMONS Server", action: nil, keyEquivalent: "")
  let line2 = NSMenuItem(title: "…", action: nil, keyEquivalent: "")
  let line3 = NSMenuItem(title: "", action: nil, keyEquivalent: "")

  func applicationDidFinishLaunching(_ n: Notification) {
    // one menu-bar item: opened again (from Finder, or at login while one runs), the newer one goes
    let me = ProcessInfo.processInfo.processIdentifier
    if let id = Bundle.main.bundleIdentifier,
       NSRunningApplication.runningApplications(withBundleIdentifier: id).contains(where: { $0.processIdentifier != me }) {
      if NODE != nil { _ = installAgents() }
      NSApp.terminate(nil); return
    }
    let fresh = NODE != nil && installAgents()
    if fresh { DispatchQueue.main.asyncAfter(deadline: .now() + 3) { self.open() } }   // the first open: the dashboard
    for l in [line1, line2, line3] { l.isEnabled = false; menu.addItem(l) }
    menu.addItem(.separator())
    add("Open the dashboard", #selector(open), "d")
    add("Pause for an hour", #selector(pauseHour), "")
    add("Pause until tomorrow", #selector(pauseDay), "")
    add("Resume", #selector(resume), "")
    menu.addItem(.separator())
    add("Quit the menu-bar item", #selector(quit), "q")
    if NODE != nil { add("Uninstall DAEMONS Server…", #selector(uninstall), "") }
    item.menu = menu
    draw(color: .systemGray, title: "not running")
    poll()
    Timer.scheduledTimer(withTimeInterval: 4, repeats: true) { _ in self.poll() }
  }
  func add(_ t: String, _ s: Selector, _ k: String) { let m = NSMenuItem(title: t, action: s, keyEquivalent: k); m.target = self; menu.addItem(m) }

  func draw(color: NSColor, title: String) {
    let img = NSImage(size: NSSize(width: 18, height: 18), flipped: false) { r in
      let ring = NSBezierPath(ovalIn: r.insetBy(dx: 2.5, dy: 2.5)); ring.lineWidth = 1.4; NSColor.labelColor.setStroke(); ring.stroke()
      let dot = NSBezierPath(ovalIn: r.insetBy(dx: 6, dy: 6)); color.setFill(); dot.fill(); return true }
    item.button?.image = img
    item.button?.toolTip = "DAEMONS Server: \(title)"
  }

  func poll() {
    URLSession.shared.dataTask(with: BASE.appendingPathComponent("api/state")) { data, _, _ in
      guard let data, let s = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
        DispatchQueue.main.async { self.draw(color: .systemGray, title: "not running"); self.line2.title = "The agent is not running"; self.line3.title = "" }
        return
      }
      let v = s["verdict"] as? [String: Any] ?? [:], mesh = s["mesh"] as? [String: Any] ?? [:], arete = s["arete"] as? [String: Any] ?? [:]
      let work = v["work"] as? Bool ?? false, holds = mesh["holds"] as? Int ?? 0, why = v["why"] as? String ?? ""
      DispatchQueue.main.async {
        self.draw(color: holds > 0 || work ? .systemGreen : .systemOrange, title: why)
        self.line1.title = "DAEMONS Server · \(s["name"] as? String ?? "")"
        self.line2.title = holds > 0 ? "Working: \(holds) job\(holds == 1 ? "" : "s")" : work ? "Ready for work" : "Resting: \(why)"
        self.line3.title = "ARETE \(arete["balance"] as? Int ?? 0) · \(arete["allowanceLeft"] as? Int ?? 0) free asks today"
      }
    }.resume()
  }
  func post(_ path: String, _ body: [String: Any]) {
    var r = URLRequest(url: BASE.appendingPathComponent(path)); r.httpMethod = "POST"
    r.setValue("application/json", forHTTPHeaderField: "content-type")
    r.httpBody = try? JSONSerialization.data(withJSONObject: body)
    URLSession.shared.dataTask(with: r) { _, _, _ in self.poll() }.resume()
  }
  @objc func open() { NSWorkspace.shared.open(BASE) }
  @objc func pauseHour() { post("api/pause", ["minutes": 60]) }
  @objc func pauseDay() { post("api/pause", ["minutes": 720]) }
  @objc func resume() { post("api/pause", ["minutes": 0]) }
  @objc func quit() { NSApp.terminate(nil) }
  @objc func uninstall() {
    let a = NSAlert()
    a.messageText = "Uninstall DAEMONS Server?"
    a.informativeText = "It stops lending this computer and no longer starts at login. Its settings, its pairing and its ARETE are kept in ~/Library/Application Support/daemons-server; drag the app to the Bin to remove it too."
    a.addButton(withTitle: "Uninstall"); a.addButton(withTitle: "Cancel")
    NSApp.activate(ignoringOtherApps: true)
    if a.runModal() == .alertFirstButtonReturn { uninstallAgents(); NSApp.terminate(nil) }
  }
}

let app = NSApplication.shared
let tray = Tray()
app.delegate = tray
app.setActivationPolicy(.accessory)
app.run()
