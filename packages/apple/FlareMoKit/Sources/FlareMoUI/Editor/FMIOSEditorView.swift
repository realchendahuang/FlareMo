#if os(iOS)
    import FlareMoDesign
    import FlareMoMarkdown
    import SwiftUI
    import UIKit

    /// iOS 侧的原生 Markdown 源码编辑器（UITextView + TextKit 2）。
    ///
    /// - 输入字号 >= 16pt（Tone UI P1-11 移动端防缩放与易读要求）；
    /// - 监听深浅色外观变化自动重算样式，切深色模式无残影；
    /// - CJK 输入法组字期（`markedTextRange != nil`）不动样式，绝不打断候选词。
    public struct FMIOSEditorView: UIViewRepresentable {
        @Binding private var text: String
        private let autoFocus: Bool
        private let controller: FMIOSEditorController?

        public init(
            text: Binding<String>,
            placeholder: String = "",
            autoFocus: Bool = false,
            controller: FMIOSEditorController? = nil
        ) {
            _ = placeholder
            _text = text
            self.autoFocus = autoFocus
            self.controller = controller
        }

        public func makeUIView(context: Context) -> FMStylingTextView {
            let view = FMStylingTextView()
            view.delegate = context.coordinator
            view.backgroundColor = .clear
            view.tintColor = UIColor(FMTone.ink.color)
            view.keyboardDismissMode = .interactive
            view.alwaysBounceVertical = true
            view.textContainerInset = UIEdgeInsets(top: 16, left: 20, bottom: 24, right: 20)
            view.textContainer.lineFragmentPadding = 0
            view.text = text
            view.typingAttributes = FMIOSEditorStyler.baseAttributes(for: view.traitCollection)
            FMIOSEditorStyler.apply(to: view.textStorage, source: text, traits: view.traitCollection)
            controller?.textView = view
            if autoFocus {
                DispatchQueue.main.async { view.becomeFirstResponder() }
            }
            return view
        }

        public func updateUIView(_ view: FMStylingTextView, context: Context) {
            controller?.textView = view
            guard view.text != text else { return }
            let selected = view.selectedRange
            view.text = text
            view.selectedRange = NSRange(
                location: min(selected.location, (text as NSString).length),
                length: 0
            )
            FMIOSEditorStyler.apply(to: view.textStorage, source: text, traits: view.traitCollection)
            view.typingAttributes = FMIOSEditorStyler.baseAttributes(for: view.traitCollection)
        }

        public func makeCoordinator() -> Coordinator {
            Coordinator(text: $text, controller: controller)
        }

        public final class Coordinator: NSObject, UITextViewDelegate {
            private let text: Binding<String>
            private weak var controller: FMIOSEditorController?

            init(text: Binding<String>, controller: FMIOSEditorController?) {
                self.text = text
                self.controller = controller
            }

            public func textViewDidChange(_ textView: UITextView) {
                text.wrappedValue = textView.text
                // 输入法组字期间不动样式：重写 attributes 会打断中文候选。
                guard textView.markedTextRange == nil else { return }
                FMIOSEditorStyler.apply(to: textView.textStorage, source: textView.text, traits: textView.traitCollection)
                textView.typingAttributes = FMIOSEditorStyler.baseAttributes(for: textView.traitCollection)
                controller?.updateTagSuggestion()
            }

            public func textViewDidChangeSelection(_ textView: UITextView) {
                controller?.updateTagSuggestion()
            }
        }
    }

    /// 外观切换时自动按当前 `UITraitCollection` 重新着色的 `UITextView`。
    public final class FMStylingTextView: UITextView {
        public override init(frame: CGRect, textContainer: NSTextContainer?) {
            super.init(frame: frame, textContainer: textContainer)
            registerForTraitChanges([UITraitUserInterfaceStyle.self]) { (self: FMStylingTextView, _) in
                guard self.markedTextRange == nil else { return }
                FMIOSEditorStyler.apply(to: self.textStorage, source: self.text, traits: self.traitCollection)
                self.typingAttributes = FMIOSEditorStyler.baseAttributes(for: self.traitCollection)
                self.tintColor = UIColor(FMTone.ink.color)
            }
        }

        @available(*, unavailable)
        required init?(coder: NSCoder) {
            fatalError("init(coder:) has not been implemented")
        }
    }

    /// iOS 侧的样式规则（Tone UI 移动端输入 >= 16pt，字重严守 400/500/600）。
    public enum FMIOSEditorStyler {
        public static let bodyFontSize: CGFloat = 16
        public static let bodyLineHeight: CGFloat = 28

        public static var baseAttributes: [NSAttributedString.Key: Any] {
            baseAttributes(for: nil)
        }

        public static func baseAttributes(for traits: UITraitCollection?) -> [NSAttributedString.Key: Any] {
            let paragraph = NSMutableParagraphStyle()
            paragraph.lineSpacing = 6
            paragraph.paragraphSpacing = 4
            paragraph.lineBreakMode = .byWordWrapping
            let inkColor = resolvedColor(FMTone.ink, traits: traits)
            return [
                .font: UIFont.systemFont(ofSize: bodyFontSize, weight: .regular),
                .foregroundColor: inkColor,
                .kern: 0,
                .paragraphStyle: paragraph,
                .ligature: 0,
            ]
        }

        public static func apply(to storage: NSTextStorage?, source: String, traits: UITraitCollection? = nil) {
            guard let storage else { return }
            let full = NSRange(location: 0, length: (source as NSString).length)
            guard full.length > 0 else { return }
            storage.beginEditing()
            defer { storage.endEditing() }
            storage.setAttributes(baseAttributes(for: traits), range: full)

            let accentColor = resolvedColor(FMTone.accent, traits: traits)
            let mutedColor = resolvedColor(FMTone.inkMuted, traits: traits)

            let nsSource = source as NSString
            let spans = FMInlineScanner.spans(in: source)

            var headingLevelByLine: [Int: Int] = [:]
            for span in spans {
                guard case let .heading(level) = span.kind else { continue }
                let lineStart = nsSource.lineRange(for: NSRange(location: span.location, length: 0)).location
                headingLevelByLine[lineStart] = level
            }
            for (lineStart, level) in headingLevelByLine {
                let lineRange = nsSource.lineRange(for: NSRange(location: lineStart, length: 0))
                storage.addAttribute(
                    .font,
                    value: font(size: headingSize(level: level), bold: true),
                    range: lineRange
                )
            }

            for span in spans {
                let range = NSRange(location: span.location, length: span.length)
                guard range.length > 0, NSMaxRange(range) <= nsSource.length else { continue }
                let lineStart = nsSource.lineRange(for: NSRange(location: span.location, length: 0)).location
                let baseSize = headingLevelByLine[lineStart].map(headingSize(level:)) ?? bodyFontSize

                switch span.kind {
                case .bold:
                    storage.addAttribute(.font, value: font(size: baseSize, bold: true), range: range)
                case .italic:
                    storage.addAttribute(.font, value: font(size: baseSize, italic: true), range: range)
                case .boldItalic:
                    storage.addAttribute(.font, value: font(size: baseSize, bold: true, italic: true), range: range)
                case .code:
                    storage.addAttributes(
                        [
                            .font: UIFont.monospacedSystemFont(ofSize: max(13, baseSize - 2), weight: .regular),
                            .foregroundColor: accentColor,
                        ],
                        range: range
                    )
                case .strikethrough:
                    storage.addAttributes(
                        [
                            .strikethroughStyle: NSUnderlineStyle.single.rawValue,
                            .foregroundColor: mutedColor,
                        ],
                        range: range
                    )
                case .link:
                    storage.addAttributes(
                        [
                            .foregroundColor: accentColor,
                            .underlineStyle: NSUnderlineStyle.single.rawValue,
                        ],
                        range: range
                    )
                case let .heading(level):
                    storage.addAttribute(
                        .font,
                        value: font(size: headingSize(level: level), bold: true),
                        range: range
                    )
                case .listMarker, .quoteMarker, .codeFence, .todoCheckbox:
                    storage.addAttribute(
                        .foregroundColor,
                        value: mutedColor,
                        range: range
                    )
                case .tag:
                    storage.addAttribute(
                        .foregroundColor,
                        value: accentColor,
                        range: range
                    )
                case .highlight:
                    break
                }
            }
        }

        private static func resolvedColor(_ token: FMColorToken, traits: UITraitCollection?) -> UIColor {
            if let traits {
                return (traits.userInterfaceStyle == .dark ? token.dark : token.light).platform
            }
            return UIColor(token.color)
        }

        static func headingSize(level: Int) -> CGFloat {
            switch level {
            case 1: 22
            case 2: 19
            case 3: 17
            default: bodyFontSize
            }
        }

        static func font(size: CGFloat, bold: Bool = false, italic: Bool = false) -> UIFont {
            let base = bold
                ? UIFont.systemFont(ofSize: size, weight: .semibold)
                : UIFont.systemFont(ofSize: size, weight: .regular)
            guard italic else { return base }
            var traits: UIFontDescriptor.SymbolicTraits = [.traitItalic]
            if bold { traits.insert(.traitBold) }
            guard let descriptor = base.fontDescriptor.withSymbolicTraits(traits) else { return base }
            return UIFont(descriptor: descriptor, size: size)
        }
    }
#endif
