#if os(iOS)
    import UIKit

    /// iOS 原生克制触感反馈（仅在高频确认动作处轻触反馈，绝不滥用）。
    @MainActor
    enum FMHaptics {
        static func impact(_ style: UIImpactFeedbackGenerator.FeedbackStyle = .light) {
            let generator = UIImpactFeedbackGenerator(style: style)
            generator.prepare()
            generator.impactOccurred()
        }

        static func selection() {
            let generator = UISelectionFeedbackGenerator()
            generator.prepare()
            generator.selectionChanged()
        }

        static func success() {
            let generator = UINotificationFeedbackGenerator()
            generator.prepare()
            generator.notificationOccurred(.success)
        }
    }
#endif
