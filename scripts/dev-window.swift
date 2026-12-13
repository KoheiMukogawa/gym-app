import AppKit
import WebKit

private struct WindowSizes {
    let phone: NSSize
    let desktop = NSSize(width: 1280, height: 900)
}

private final class DebugWindow: NSWindow {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }
}

private final class WindowModeHandler: NSObject, WKScriptMessageHandler {
    weak var window: NSWindow?
    let sizes: WindowSizes

    init(window: NSWindow, sizes: WindowSizes) {
        self.window = window
        self.sizes = sizes
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let window else { return }

        if message.name == "windowDrag" {
            guard let event = NSApplication.shared.currentEvent,
                  event.type == .leftMouseDown else { return }
            window.performDrag(with: event)
            return
        }

        guard message.name == "windowMode",
              let body = message.body as? [String: Any],
              let mode = body["mode"] as? String,
              !mode.isEmpty else { return }

        let size = mode == "desktop" ? sizes.desktop : sizes.phone
        let current = window.frame
        let next = NSRect(
            x: current.midX - size.width / 2,
            y: current.midY - size.height / 2,
            width: size.width,
            height: size.height
        )
        window.setFrame(next, display: true, animate: true)
    }
}

private final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private let url: URL
    private let sizes: WindowSizes
    private var window: NSWindow?
    private var modeHandler: WindowModeHandler?

    init(url: URL, phoneSize: NSSize) {
        self.url = url
        self.sizes = WindowSizes(phone: phoneSize)
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let configuration = WKWebViewConfiguration()
        let controller = WKUserContentController()
        configuration.userContentController = controller

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.setValue(false, forKey: "drawsBackground")
        webView.wantsLayer = true
        webView.layer?.backgroundColor = NSColor.clear.cgColor
        if #available(macOS 13.3, *) {
            webView.isInspectable = true
        }

        let window = DebugWindow(
            contentRect: NSRect(origin: .zero, size: sizes.phone),
            styleMask: [.borderless],
            backing: .buffered,
            defer: false
        )
        window.backgroundColor = .clear
        window.isOpaque = false
        window.hasShadow = false
        window.isMovableByWindowBackground = false
        window.collectionBehavior = [.fullScreenAuxiliary]
        window.contentView = webView
        window.delegate = self
        window.center()

        let modeHandler = WindowModeHandler(window: window, sizes: sizes)
        controller.add(modeHandler, name: "windowMode")
        controller.add(modeHandler, name: "windowDrag")
        self.modeHandler = modeHandler
        self.window = window

        webView.load(URLRequest(url: url))
        window.makeKeyAndOrderFront(nil)
        NSApplication.shared.activate(ignoringOtherApps: true)
    }

    func windowWillClose(_ notification: Notification) {
        NSApplication.shared.terminate(nil)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }
}

private func installMainMenu() {
    let mainMenu = NSMenu()
    let appItem = NSMenuItem()
    mainMenu.addItem(appItem)

    let appMenu = NSMenu()
    appMenu.addItem(withTitle: "Glog Debugを終了", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    appItem.submenu = appMenu
    NSApplication.shared.mainMenu = mainMenu
}

guard CommandLine.arguments.count == 4,
      let url = URL(string: CommandLine.arguments[1]),
      let width = Double(CommandLine.arguments[2]),
      let height = Double(CommandLine.arguments[3]) else {
    fputs("Usage: dev-window <url> <phone-width> <phone-height>\n", stderr)
    exit(2)
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
installMainMenu()
private let delegate = AppDelegate(url: url, phoneSize: NSSize(width: width, height: height))
app.delegate = delegate
app.run()
