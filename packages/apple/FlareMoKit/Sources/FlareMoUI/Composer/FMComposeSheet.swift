#if os(iOS)
    import FlareMoDesign
    import SwiftUI

    /// iOS 全屏记录编辑器（支持「新建记录」与「编辑记录」双模式）。
    ///
    /// - 编辑已有记录改动后点取消弹出防误丢确认；未改动直接关闭；
    /// - 输入 `#` 实时呈现已有标签补全条；
    /// - 底部常驻 Markdown 工具条全部保证 >= 44pt 触控热区，字号 >= 16pt。
    public struct FMComposeSheet: View {
        @Binding private var text: String
        private let title: String
        private let submitTitle: String
        private let availableTags: [String]
        private let originalText: String?
        private let onCancel: (() -> Void)?
        private let onSend: () -> Void

        @Environment(\.dismiss) private var dismiss
        @StateObject private var editorController = FMIOSEditorController()
        @State private var discardConfirmPresented = false

        public init(
            text: Binding<String>,
            title: String = "新建记录",
            submitTitle: String = "保存记录",
            availableTags: [String] = [],
            originalText: String? = nil,
            onCancel: (() -> Void)? = nil,
            onSend: @escaping () -> Void
        ) {
            _text = text
            self.title = title
            self.submitTitle = submitTitle
            self.availableTags = availableTags
            self.originalText = originalText
            self.onCancel = onCancel
            self.onSend = onSend
        }

        public var body: some View {
            NavigationStack {
                VStack(spacing: 0) {
                    ZStack(alignment: .topLeading) {
                        FMIOSEditorView(
                            text: $text,
                            placeholder: "",
                            autoFocus: true,
                            controller: editorController
                        )
                        .scrollContentBackground(.hidden)

                        if text.isEmpty {
                            Text("记点什么…")
                                .font(.system(size: FMTone.Metrics.mobileInputFontSize, weight: .regular))
                                .foregroundStyle(FMTone.inkFaint.color)
                                .padding(.top, 16)
                                .padding(.leading, 20)
                                .allowsHitTesting(false)
                                .accessibilityHidden(true)
                        }
                    }

                    if !matchingTags.isEmpty {
                        tagSuggestionBar
                    }

                    markdownToolbarBar
                }
                .background(FMTone.canvas.color.ignoresSafeArea())
                .navigationTitle(title)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button {
                            handleCancelTap()
                        } label: {
                            Text("取消")
                                .font(.system(size: 15, weight: .regular))
                                .foregroundStyle(FMTone.inkSecondary.color)
                                .frame(minWidth: FMTone.Metrics.minTouchTarget, minHeight: FMTone.Metrics.minTouchTarget)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                    ToolbarItem(placement: .confirmationAction) {
                        Button {
                            onSend()
                        } label: {
                            Text(submitTitle)
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(canSave ? FMTone.inkOnPrimary.color : FMTone.inkFaint.color)
                                .padding(.horizontal, 12)
                                .frame(height: 32)
                                .background {
                                    Capsule(style: .continuous)
                                        .fill(canSave ? FMTone.primary.color : FMTone.subtle.color)
                                }
                                .frame(minHeight: FMTone.Metrics.minTouchTarget)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .disabled(!canSave)
                    }
                }
                .confirmationDialog(
                    "放弃未保存的更改？",
                    isPresented: $discardConfirmPresented,
                    titleVisibility: .visible
                ) {
                    Button("放弃更改", role: .destructive) {
                        performCancel()
                    }
                    Button("继续编辑", role: .cancel) {}
                }
            }
        }

        private var hasUnsavedEditChanges: Bool {
            guard let originalText else { return false }
            return text != originalText
        }

        private func handleCancelTap() {
            if hasUnsavedEditChanges {
                editorController.resignFocus()
                discardConfirmPresented = true
            } else {
                performCancel()
            }
        }

        private func performCancel() {
            if let onCancel {
                onCancel()
            } else {
                dismiss()
            }
        }

        private var canSave: Bool {
            !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }

        private var matchingTags: [String] {
            guard let prefix = editorController.activeTagPrefix else { return [] }
            if prefix.isEmpty {
                return Array(availableTags.prefix(8))
            }
            return availableTags
                .filter { $0.localizedCaseInsensitiveContains(prefix) && $0 != prefix }
                .prefix(8)
                .map { $0 }
        }

        private var tagSuggestionBar: some View {
            VStack(spacing: 0) {
                Rectangle()
                    .fill(FMTone.border.color)
                    .frame(height: 1)

                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(matchingTags, id: \.self) { tag in
                            Button {
                                editorController.applyTagCompletion(tag)
                            } label: {
                                Text("#\(tag)")
                                    .font(.system(size: 13, weight: .medium))
                                    .foregroundStyle(FMTone.ink.color)
                                    .padding(.horizontal, 12)
                                    .frame(minHeight: 36)
                                    .background {
                                        Capsule(style: .continuous)
                                            .fill(FMTone.subtle.color)
                                    }
                                    .frame(minHeight: FMTone.Metrics.minTouchTarget)
                                    .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("插入标签 \(tag)")
                        }
                    }
                    .padding(.horizontal, 16)
                }
                .background(FMTone.surface.color)
            }
        }

        private var markdownToolbarBar: some View {
            VStack(spacing: 0) {
                Rectangle()
                    .fill(FMTone.border.color)
                    .frame(height: 1)

                HStack(spacing: 0) {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 2) {
                            toolbarButton("bold", label: "加粗") { editorController.wrap("**") }
                            toolbarButton("italic", label: "斜体") { editorController.wrap("*") }
                            toolbarButton("chevron.left.forwardslash.chevron.right", label: "行内代码") { editorController.wrap("`") }
                            toolbarButton("list.bullet", label: "无序列表") { editorController.toggleLinePrefix("- ") }
                            toolbarButton("checklist", label: "待办列表") { editorController.toggleLinePrefix("- [ ] ") }
                            toolbarButton("text.quote", label: "引用") { editorController.toggleLinePrefix("> ") }
                            toolbarButton("number", label: "标签") { editorController.insert("#") }
                        }
                    }

                    Spacer(minLength: 4)

                    toolbarButton("keyboard.chevron.compact.down", label: "收起键盘") {
                        editorController.resignFocus()
                    }
                }
                .padding(.horizontal, 8)
                .padding(.vertical, 2)
                .background(FMTone.surface.color)
            }
        }

        private func toolbarButton(_ symbol: String, label: String, action: @escaping () -> Void) -> some View {
            Button(action: action) {
                Image(systemName: symbol)
                    .font(.system(size: 16, weight: .medium))
                    .foregroundStyle(FMTone.ink.color)
                    .frame(minWidth: FMTone.Metrics.minTouchTarget, minHeight: FMTone.Metrics.minTouchTarget)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(label)
        }
    }
#endif
