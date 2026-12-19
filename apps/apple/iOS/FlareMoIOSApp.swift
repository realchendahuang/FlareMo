import FlareMoDesign
import FlareMoUI
import SwiftUI

/// iOS App 入口。
///
/// 挂载 Tone UI 根画布与持久化外观偏好，底层本地库（SQLite）与 macOS 共用同一套 `FMAppModel`。
@main
struct FlareMoIOSApp: App {
    @State private var model = FMAppModel()

    var body: some Scene {
        WindowGroup {
            FMPhoneRoot(model: model)
                .background(FMTone.canvas.color)
                .preferredColorScheme(model.appearance.colorScheme)
        }
    }
}
