import AppKit
import Foundation

/// Minimal Launch Services bridge. Browser behavior stays in the Rust core;
/// AppKit is used only because macOS delivers URL and document opens as app events.
final class LindenAppDelegate: NSObject, NSApplicationDelegate {
    private var handledRequest = false
    private var fallbackTimer: Timer?
    private var terminationTimer: Timer?

    func applicationDidFinishLaunching(_ notification: Notification) {
        // Finder launches have no URL event. Give Launch Services a moment to
        // deliver an open-URL/open-file event before falling back to the home page.
        guard !handledRequest else { return }
        fallbackTimer = Timer.scheduledTimer(
            timeInterval: 0.5,
            target: self,
            selector: #selector(openHomeWhenNoRequestArrives),
            userInfo: nil,
            repeats: false
        )
    }

    func application(_ application: NSApplication, open urls: [URL]) {
        dispatch(urls.map(\.absoluteString))
    }

    func application(_ sender: NSApplication, openFiles filenames: [String]) {
        let opened = dispatch(filenames.map { URL(fileURLWithPath: $0).absoluteString })
        sender.reply(toOpenOrPrint: opened ? .success : .failure)
    }

    func application(_ sender: NSApplication, openFile filename: String) -> Bool {
        dispatch([URL(fileURLWithPath: filename).absoluteString])
    }

    @objc private func openHomeWhenNoRequestArrives() {
        guard !handledRequest else { return }
        dispatch(["https://ftrevino739-ctrl.github.io/Linden/"])
    }

    @objc private func terminateAfterIdle() {
        NSApp.terminate(nil)
    }

    @discardableResult
    private func dispatch(_ targets: [String]) -> Bool {
        guard !targets.isEmpty else { return false }
        handledRequest = true
        fallbackTimer?.invalidate()
        fallbackTimer = nil
        terminationTimer?.invalidate()
        terminationTimer = nil

        let rustCore = Bundle.main.bundleURL
            .appendingPathComponent("Contents/MacOS/linden-core", isDirectory: false)

        var allRequestsStarted = true
        do {
            for target in targets {
                let process = Process()
                process.executableURL = rustCore
                process.arguments = ["--open", target]
                process.standardInput = FileHandle.nullDevice
                process.standardOutput = FileHandle.nullDevice
                process.standardError = FileHandle.nullDevice

                try process.run()
                // The Rust core starts Gecko asynchronously and exits promptly.
                process.waitUntilExit()
                guard process.terminationStatus == 0 else {
                    NSLog("Linden could not hand off an OS-open request to Gecko.")
                    allRequestsStarted = false
                    break
                }
            }
        } catch {
            NSLog("Linden could not start its Rust browser core: %@", error.localizedDescription)
            allRequestsStarted = false
        }

        // Keep the bridge alive long enough for Launch Services to deliver a
        // burst of URL and file-open events to the same application instance.
        terminationTimer = Timer.scheduledTimer(
            timeInterval: 5.0,
            target: self,
            selector: #selector(terminateAfterIdle),
            userInfo: nil,
            repeats: false
        )
        return allRequestsStarted
    }
}

let application = NSApplication.shared
application.setActivationPolicy(.accessory)
let delegate = LindenAppDelegate()
application.delegate = delegate
application.run()
