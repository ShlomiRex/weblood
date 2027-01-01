// PSXNightHaunt.app — native macOS desktop shell for the weblood ECS game.
// Starts a local static server for the repo root (python3 http.server, port 8131; reuses an
// already-running server) and shows examples/game-cube-rush/index.html in a WKWebView window.
// The game itself is the same weblood ECS game as on the web (kernel wasm + host wl.js).
import Cocoa
import WebKit

func repoRoot() -> URL {
    // app lives at <repo>/dist/desktop/PSXNightHaunt.app -> go up 4 levels
    var u = Bundle.main.bundleURL
    for _ in 0..<4 { u = u.deletingLastPathComponent() }
    return u
}

class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    var window: NSWindow!
    var web: WKWebView!
    var server: Process?
    let smoke = CommandLine.arguments.contains("--smoke")

    func serverUp() -> Bool {
        let url = URL(string: "http://127.0.0.1:8131/sw-helper.html")!
        let sem = DispatchSemaphore(value: 0); var up = false
        URLSession.shared.dataTask(with: url) { _, resp, _ in up = (resp as? HTTPURLResponse)?.statusCode == 200; sem.signal() }.resume()
        _ = sem.wait(timeout: .now() + 2)
        return up
    }

    func applicationDidFinishLaunching(_ n: Notification) {
        let root = repoRoot()
        if !serverUp() {
            let p = Process()
            p.executableURL = URL(fileURLWithPath: "/usr/bin/env")
            p.arguments = ["python3", "-m", "http.server", "8131", "--bind", "127.0.0.1"]
            p.currentDirectoryURL = root
            p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
            try? p.run(); server = p
        }
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 720),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "PSX Night Haunt — weblood ECS"
        let cfg = WKWebViewConfiguration()
        web = WKWebView(frame: window.contentView!.bounds, configuration: cfg)
        web.autoresizingMask = [.width, .height]
        web.navigationDelegate = self
        window.contentView!.addSubview(web)
        window.center(); window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6, execute: DispatchWorkItem(block: {
            self.web.load(URLRequest(url: URL(string: "http://127.0.0.1:8131/sw-helper.html")!))
        }))
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if webView.url?.lastPathComponent == "sw-helper.html" {
            webView.load(URLRequest(url: URL(string: "http://127.0.0.1:8131/examples/psx-night-haunt/index.html")!))
            if smoke {
                DispatchQueue.main.asyncAfter(deadline: .now() + 7.0, execute: DispatchWorkItem(block: {
                    self.web.evaluateJavaScript("JSON.stringify(window.__demo || null)") { res, err in
                        print("SMOKE_DEMO:" + String(describing: res ?? err ?? "nil"))
                        self.web.evaluateJavaScript("document.getElementById('hud').innerText") { r2, _ in
                            print("SMOKE_HUD:" + String(describing: r2 ?? ""))
                            NSApp.terminate(nil)
                        }
                    }
                }))
            }
        }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ n: Notification) { server?.terminate() }
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let delegate = AppDelegate()
app.delegate = delegate
app.run()
