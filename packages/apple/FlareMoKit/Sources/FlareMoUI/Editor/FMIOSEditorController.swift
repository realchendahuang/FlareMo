#if os(iOS)
    import UIKit

    /// 键盘上方工具栏与编辑器的连接点。
    ///
    /// 工具栏按钮要「作用在光标/选区上」，而 SwiftUI 的 `@Binding<String>` 拿不到选区。
    /// 所以让 representable 把 `UITextView` 挂到这里，工具栏通过它做包装、插入、标签补全与收起键盘——
    /// 所有修改都走同一条路径，`textViewDidChange` 会照常触发样式重算。
    @MainActor
    public final class FMIOSEditorController: ObservableObject {
        weak var textView: UITextView?

        /// 当前光标处正在输入的 `#标签` 前缀（nil 表示光标不在标签输入态）。
        @Published public var activeTagPrefix: String?

        public init() {}

        /// 用标记包住选区；没有选区就插入一对标记并把光标放在中间。
        public func wrap(_ marker: String) {
            guard let textView else { return }
            let source = textView.text as NSString
            let selection = textView.selectedRange
            let selected = selection.length > 0 ? source.substring(with: selection) : ""
            let replacement = marker + selected + marker
            let cursorOffset = marker.utf16.count + selected.utf16.count
            replace(in: textView, range: selection, with: replacement, cursorOffset: cursorOffset)
        }

        /// 在每一行的行首加/去掉前缀（列表、待办、引用）。
        public func toggleLinePrefix(_ prefix: String) {
            guard let textView else { return }
            let source = textView.text as NSString
            let selection = textView.selectedRange
            let lineRange = source.lineRange(for: selection)
            let block = source.substring(with: lineRange)
            let lines = block.components(separatedBy: "\n")
            let allPrefixed = lines.filter { !$0.isEmpty }.allSatisfy { $0.hasPrefix(prefix) }
            let updated = lines.map { line -> String in
                if line.isEmpty { return line }
                return allPrefixed ? String(line.dropFirst(prefix.count)) : prefix + line
            }
            replace(
                in: textView,
                range: lineRange,
                with: updated.joined(separator: "\n"),
                cursorOffset: nil
            )
        }

        /// 在光标处插入一段文本（标签、分隔线）。
        public func insert(_ text: String) {
            guard let textView else { return }
            replace(in: textView, range: textView.selectedRange, with: text, cursorOffset: text.utf16.count)
            updateTagSuggestion()
        }

        /// 用选中的标签名补全当前正在输入的 `#前缀`（带尾空格）。
        public func applyTagCompletion(_ tag: String) {
            guard let textView else { return }
            let source = textView.text as NSString
            let caret = min(textView.selectedRange.location, source.length)
            if let tokenRange = Self.activeTagRange(in: source, caret: caret) {
                let insertion = "#\(tag) "
                replace(in: textView, range: tokenRange, with: insertion, cursorOffset: insertion.utf16.count)
            } else {
                let insertion = "#\(tag) "
                replace(in: textView, range: textView.selectedRange, with: insertion, cursorOffset: insertion.utf16.count)
            }
            activeTagPrefix = nil
        }

        /// 收起键盘。
        public func resignFocus() {
            textView?.resignFirstResponder()
        }

        /// 由 delegate 在选区或内容变化时刷新当前 `#标签` 补全前缀。
        public func updateTagSuggestion() {
            guard let textView, textView.markedTextRange == nil else {
                activeTagPrefix = nil
                return
            }
            let source = textView.text as NSString
            let caret = min(textView.selectedRange.location, source.length)
            guard textView.selectedRange.length == 0,
                  let range = Self.activeTagRange(in: source, caret: caret)
            else {
                activeTagPrefix = nil
                return
            }
            let token = source.substring(with: range)
            activeTagPrefix = token.hasPrefix("#") ? String(token.dropFirst()) : nil
        }

        /// 从光标往前扫，若紧邻 `#` 或 `#前缀`（且 `#` 前是行首或空白）返回该区间。
        static func activeTagRange(in source: NSString, caret: Int) -> NSRange? {
            guard caret > 0, caret <= source.length else { return nil }
            var pos = caret
            while pos > 0 {
                let ch = source.character(at: pos - 1)
                if ch == 35 /* # */ {
                    if pos - 1 == 0 {
                        return NSRange(location: pos - 1, length: caret - (pos - 1))
                    }
                    let before = source.character(at: pos - 2)
                    if before == 32 || before == 10 || before == 9 || before == 13 {
                        return NSRange(location: pos - 1, length: caret - (pos - 1))
                    }
                    return nil
                }
                if ch == 32 || ch == 10 || ch == 9 || ch == 13 {
                    return nil
                }
                pos -= 1
            }
            return nil
        }

        private func replace(
            in textView: UITextView,
            range: NSRange,
            with replacement: String,
            cursorOffset: Int?
        ) {
            guard let start = textView.position(from: textView.beginningOfDocument, offset: range.location),
                  let end = textView.position(from: start, offset: range.length),
                  let textRange = textView.textRange(from: start, to: end)
            else { return }
            textView.replace(textRange, withText: replacement)
            if let cursorOffset {
                let caret = range.location + cursorOffset
                textView.selectedRange = NSRange(location: caret, length: 0)
            }
            textView.scrollRangeToVisible(textView.selectedRange)
        }
    }
#endif
