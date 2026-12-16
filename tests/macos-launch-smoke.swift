import CoreGraphics
import Foundation

func hasVisibleWindow(for pid: Int32) -> Bool {
    let options: CGWindowListOption = [.optionOnScreenOnly, .excludeDesktopElements]
    let windows = CGWindowListCopyWindowInfo(options, kCGNullWindowID) as? [[String: Any]] ?? []
    return windows.contains { window in
        guard window[kCGWindowOwnerPID as String] as? Int32 == pid,
              window[kCGWindowLayer as String] as? Int == 0,
              let bounds = window[kCGWindowBounds as String] as? NSDictionary,
              let frame = CGRect(dictionaryRepresentation: bounds as CFDictionary) else { return false }
        return frame.width >= 300 && frame.height >= 300
    }
}

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}

func runSmokeTest() {
    guard CommandLine.arguments.count == 3,
          let bundle = Bundle(path: CommandLine.arguments[1]),
          let executable = bundle.executableURL else {
        fail("Usage: swift tests/macos-launch-smoke.swift APP_BUNDLE MARKDOWN_FILE")
    }

    let app = Process()
    app.executableURL = executable
    app.arguments = [CommandLine.arguments[2]]
    do {
        try app.run()
    } catch {
        fail("Could not launch the application: \(error)")
    }

    let deadline = ProcessInfo.processInfo.systemUptime + 30
    var windowSince: TimeInterval?
    while app.isRunning {
        let now = ProcessInfo.processInfo.systemUptime
        if hasVisibleWindow(for: app.processIdentifier) {
            if let windowSince, now - windowSince >= 2 {
                app.terminate()
                print("Verified that the macOS application opened and kept a visible desktop window.")
                return
            }
            if windowSince == nil { windowSince = now }
        } else {
            windowSince = nil
        }
        if now >= deadline { break }
        Thread.sleep(forTimeInterval: 0.25)
    }

    if app.isRunning {
        app.terminate()
        fail("The application did not keep a visible desktop window within 30 seconds.")
    }
    fail("The application exited before the window check completed (status \(app.terminationStatus)).")
}

runSmokeTest()
