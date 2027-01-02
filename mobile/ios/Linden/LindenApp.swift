import SwiftUI

@main
struct LindenApp: App {
    var body: some Scene {
        WindowGroup {
            BrowserScreen()
                .preferredColorScheme(.dark)
        }
    }
}
