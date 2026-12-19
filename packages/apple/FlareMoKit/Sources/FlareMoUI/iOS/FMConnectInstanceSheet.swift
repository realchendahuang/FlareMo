#if os(iOS)
    import FlareMoCore
    import FlareMoDesign
    import SwiftUI
    import UIKit

    /// iOS 连接新实例面板：支持设备配对码（RFC 8628）与访问令牌（PAT）两种方式。
    ///
    /// 严守 Tone UI 极简与无障碍红线：
    /// - 零冗余副标题，非必填备注按需展开（P0-03）；
    /// - 配对等待态直接平铺主舞台（零外卡套内框，P0-04），并隐藏模式切换避免低对比禁用灰块（P1-11）；
    /// - 所有输入框 >= 16pt，控件描边 >= 3:1（`borderControl`），全部按钮触控热区 >= 44pt；
    /// - 提交立即收起键盘，报错横幅采用高对比语义 Token 完整可见；切模式自动清除旧错；
    /// - PAT 使用禁用 AutoFill 的非密码文本框，彻底避免切换模式误弹 iOS「保存密码？」拦截框。
    public struct FMConnectInstanceSheet: View {
        private enum Mode: String, CaseIterable, Identifiable {
            case device
            case pat

            var id: String { rawValue }
            var title: String {
                switch self {
                case .device: "配对码"
                case .pat: "访问令牌"
                }
            }
        }

        private enum Field: Hashable {
            case url
            case pat
            case alias
        }

        private let sync: FMSyncCoordinator
        @Environment(\.dismiss) private var dismiss

        @State private var mode: Mode = .device
        @State private var instanceURL = ""
        @State private var alias = ""
        @State private var showAliasField = false
        @State private var patToken = ""
        @State private var copiedCode = false
        @State private var didStartPairing = false
        @FocusState private var focusedField: Field?

        public init(sync: FMSyncCoordinator) {
            self.sync = sync
        }

        public var body: some View {
            NavigationStack {
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        if !isPairingInProgress {
                            modeSwitcher
                        }

                        if case let .awaitingApproval(userCode, verificationURL) = sync.state, mode == .device {
                            awaitingApprovalView(userCode: userCode, verificationURL: verificationURL)
                        } else {
                            formFields
                            actionSection
                        }

                        if case let .failed(message) = sync.state {
                            errorBanner(message: message)
                        }
                    }
                    .padding(20)
                }
                .scrollDismissesKeyboard(.interactively)
                .background(FMTone.canvas.color.ignoresSafeArea())
                .navigationTitle("连接实例")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button {
                            dismissKeyboard()
                            if isPairingInProgress {
                                sync.cancelPairing()
                            } else {
                                sync.clearTransientError()
                            }
                            dismiss()
                        } label: {
                            Text("取消")
                                .font(.system(size: 15, weight: .regular))
                                .foregroundStyle(FMTone.inkSecondary.color)
                                .frame(minWidth: FMTone.Metrics.minTouchTarget, minHeight: FMTone.Metrics.minTouchTarget)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }
                .onChange(of: sync.state) { oldValue, newValue in
                    if didStartPairing, case .idle = newValue, oldValue != .idle {
                        FMHaptics.success()
                        dismiss()
                    }
                }
            }
        }

        private var modeSwitcher: some View {
            HStack(spacing: 6) {
                ForEach(Mode.allCases) { item in
                    let selected = mode == item
                    Button {
                        guard mode != item else { return }
                        dismissKeyboard()
                        sync.clearTransientError()
                        mode = item
                    } label: {
                        Text(item.title)
                            .font(.system(size: 14, weight: selected ? .semibold : .regular))
                            .foregroundStyle(selected ? FMTone.ink.color : FMTone.inkMuted.color)
                            .frame(maxWidth: .infinity, minHeight: FMTone.Metrics.minTouchTarget)
                            .modifier(SegmentBackgroundModifier(isSelected: selected))
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(selected ? [.isSelected] : [])
                }
            }
            .padding(4)
            .background {
                RoundedRectangle(cornerRadius: FMTone.Radius.lg, style: .continuous)
                    .fill(FMTone.subtle.color)
            }
        }

        private var isPairingInProgress: Bool {
            switch sync.state {
            case .requestingCode, .awaitingApproval: true
            default: false
            }
        }

        private var trimmedURL: String {
            instanceURL.trimmingCharacters(in: .whitespacesAndNewlines)
        }

        private var trimmedPAT: String {
            patToken.trimmingCharacters(in: .whitespacesAndNewlines)
        }

        private var formFields: some View {
            VStack(alignment: .leading, spacing: 16) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("实例地址")
                        .font(.system(size: 13, weight: .medium))
                        .foregroundStyle(FMTone.inkSecondary.color)

                    TextField(
                        "",
                        text: $instanceURL,
                        prompt: Text("https://flaremo.kosx.ai").foregroundStyle(FMTone.inkFaint.color)
                    )
                    .font(.system(size: FMTone.Metrics.mobileInputFontSize))
                    .foregroundStyle(FMTone.ink.color)
                    .keyboardType(.URL)
                    .textContentType(.none)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(mode == .pat ? .next : .go)
                    .focused($focusedField, equals: .url)
                    .onSubmit {
                        if mode == .pat {
                            focusedField = .pat
                        } else {
                            submitConnection()
                        }
                    }
                    .padding(.horizontal, 14)
                    .frame(minHeight: FMTone.Metrics.minTouchTarget + 4)
                    .background {
                        RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                            .fill(FMTone.surface.color)
                    }
                    .overlay {
                        RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                            .strokeBorder(FMTone.borderControl.color, lineWidth: 1)
                    }
                    .accessibilityLabel("实例地址")
                }

                if mode == .pat {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("访问令牌（PAT）")
                            .font(.system(size: 13, weight: .medium))
                            .foregroundStyle(FMTone.inkSecondary.color)

                        // 不使用 SecureField，避免切换模式或提交时触发 iOS AutoFill 误弹「保存密码？」拦截框。
                        TextField(
                            "",
                            text: $patToken,
                            prompt: Text("memos_pat_…").foregroundStyle(FMTone.inkFaint.color)
                        )
                        .font(.system(size: FMTone.Metrics.mobileInputFontSize, design: .monospaced))
                        .foregroundStyle(FMTone.ink.color)
                        .textContentType(.none)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .privacySensitive()
                        .submitLabel(.go)
                        .focused($focusedField, equals: .pat)
                        .onSubmit(submitConnection)
                        .padding(.horizontal, 14)
                        .frame(minHeight: FMTone.Metrics.minTouchTarget + 4)
                        .background {
                            RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                                .fill(FMTone.surface.color)
                        }
                        .overlay {
                            RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                                .strokeBorder(FMTone.borderControl.color, lineWidth: 1)
                        }
                        .accessibilityLabel("访问令牌")
                    }
                }

                if showAliasField {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("备注名称（可选）")
                            .font(.system(size: 13, weight: .medium))
                            .foregroundStyle(FMTone.inkSecondary.color)

                        TextField(
                            "",
                            text: $alias,
                            prompt: Text("个人实例").foregroundStyle(FMTone.inkFaint.color)
                        )
                        .font(.system(size: FMTone.Metrics.mobileInputFontSize))
                        .foregroundStyle(FMTone.ink.color)
                        .textContentType(.none)
                        .focused($focusedField, equals: .alias)
                        .padding(.horizontal, 14)
                        .frame(minHeight: FMTone.Metrics.minTouchTarget + 4)
                        .background {
                            RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                                .fill(FMTone.surface.color)
                        }
                        .overlay {
                            RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                                .strokeBorder(FMTone.borderControl.color, lineWidth: 1)
                        }
                        .accessibilityLabel("备注名称")
                    }
                } else {
                    Button {
                        showAliasField = true
                        focusedField = .alias
                    } label: {
                        HStack(spacing: 6) {
                            Image(systemName: "plus")
                                .font(.system(size: 12, weight: .medium))
                            Text("添加备注名称（可选）")
                                .font(.system(size: 14, weight: .regular))
                        }
                        .foregroundStyle(FMTone.inkMuted.color)
                        .frame(minHeight: FMTone.Metrics.minTouchTarget, alignment: .leading)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
        }

        private var canSubmit: Bool {
            mode == .device
                ? (!trimmedURL.isEmpty && !isPairingInProgress)
                : (!trimmedURL.isEmpty && !trimmedPAT.isEmpty && !isPairingInProgress)
        }

        private var actionSection: some View {
            Button(action: submitConnection) {
                HStack(spacing: 8) {
                    if case .requestingCode = sync.state {
                        ProgressView()
                            .tint(FMTone.inkOnPrimary.color)
                    }
                    Text(mode == .device ? "获取配对码" : "验证并连接")
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(FMTonePrimaryButtonStyle())
            .disabled(!canSubmit)
        }

        private func submitConnection() {
            guard canSubmit else { return }
            dismissKeyboard()
            didStartPairing = true
            if mode == .device {
                sync.connect(instanceURL: trimmedURL, alias: alias)
            } else {
                _Concurrency.Task {
                    let ok = await sync.connectWithPAT(instanceURL: trimmedURL, token: trimmedPAT, alias: alias)
                    if ok {
                        FMHaptics.success()
                        dismiss()
                    }
                }
            }
        }

        private func dismissKeyboard() {
            focusedField = nil
            UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
        }

        /// 等待授权确认：直接平铺主舞台，零外卡套内框。
        private func awaitingApprovalView(userCode: String, verificationURL: URL) -> some View {
            VStack(spacing: 20) {
                Text("在浏览器确认配对码")
                    .font(.system(size: 15, weight: .medium))
                    .foregroundStyle(FMTone.inkSecondary.color)
                    .padding(.top, 12)

                Text(userCode)
                    .font(.system(size: 32, weight: .semibold, design: .monospaced).monospacedDigit())
                    .foregroundStyle(FMTone.ink.color)
                    .textSelection(.enabled)
                    .padding(.vertical, 16)
                    .padding(.horizontal, 24)
                    .frame(maxWidth: .infinity)
                    .fmToneCard(cornerRadius: FMTone.Radius.lg)

                VStack(spacing: 12) {
                    Link(destination: verificationURL) {
                        Text("打开浏览器确认")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(FMTonePrimaryButtonStyle())

                    Button {
                        UIPasteboard.general.string = userCode
                        copiedCode = true
                        _Concurrency.Task {
                            try? await _Concurrency.Task.sleep(for: .seconds(1.5))
                            copiedCode = false
                        }
                    } label: {
                        Text(copiedCode ? "已复制配对码" : "复制配对码")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(FMToneSecondaryButtonStyle())
                }

                HStack(spacing: 8) {
                    ProgressView()
                        .controlSize(.small)
                    Text("等待授权确认…")
                        .font(.system(size: 13))
                        .foregroundStyle(FMTone.inkMuted.color)
                }
                .padding(.top, 4)

                Button {
                    sync.cancelPairing()
                } label: {
                    Text("取消配对")
                        .font(.system(size: 14, weight: .medium))
                        .foregroundStyle(FMTone.inkMuted.color)
                        .frame(maxWidth: .infinity, minHeight: FMTone.Metrics.minTouchTarget)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .frame(maxWidth: .infinity)
        }

        private func errorBanner(message: String) -> some View {
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: "exclamationmark.triangle")
                    .font(.system(size: 15, weight: .medium))
                    .foregroundStyle(FMTone.dangerInk.color)
                    .padding(.top, 1)
                Text(message)
                    .font(.system(size: 14))
                    .foregroundStyle(FMTone.dangerInk.color)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(14)
            .background {
                RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                    .fill(FMTone.dangerSoft.color)
                    .overlay {
                        RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                            .strokeBorder(FMTone.dangerBorder.color, lineWidth: 1)
                    }
            }
            .accessibilityElement(children: .combine)
        }
    }

    private struct SegmentBackgroundModifier: ViewModifier {
        let isSelected: Bool

        @ViewBuilder
        func body(content: Content) -> some View {
            if isSelected {
                content.fmToneSelectedSegment(cornerRadius: FMTone.Radius.md)
            } else {
                content
            }
        }
    }
#endif
