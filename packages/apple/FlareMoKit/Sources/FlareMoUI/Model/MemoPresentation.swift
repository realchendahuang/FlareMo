import FlareMoDesign
import SwiftUI

/// 加载本地库之前，列表与编辑器先吃这一层展示模型。
///
/// 为什么要在 UI 里留一层：GRDB 的 `Memo` 是存储模型（带 embedding 状态、
/// team、payload 等一堆 UI 不关心的列）。界面只认展示模型，这样存储层改列
/// 不会波及视图，预览与快照测试也不需要建库。
public struct MemoPresentation: Identifiable, Hashable, Sendable {
    public let id: String
    public let content: String
    public let createdAt: Date
    public let tags: [String]
    public let isPinned: Bool
    public let commentCount: Int
    /// 正文里的附件占位（v1 只显示占位，不内联图片）
    public let hasAttachment: Bool

    public init(
        id: String,
        content: String,
        createdAt: Date,
        tags: [String] = [],
        isPinned: Bool = false,
        commentCount: Int = 0,
        hasAttachment: Bool = false
    ) {
        self.id = id
        self.content = content
        self.createdAt = createdAt
        self.tags = tags
        self.isPinned = isPinned
        self.commentCount = commentCount
        self.hasAttachment = hasAttachment
    }

    /// 列表里显示的第一行（flomo 的速记没有标题，第一行就是它的"标题"）。
    public var firstLine: String {
        content.split(separator: "\n", omittingEmptySubsequences: true)
            .first.map(String.init) ?? ""
    }

    /// 去掉第一行之后的剩余正文。
    /// 读屏软件念出来的一整句话。
    ///
    /// 卡片是视觉排版（时间、标签、正文分块），直接让 VoiceOver 逐块念会碎成一地。
    /// 这里按「时间 → 标签 → 正文 → 附加信息」的顺序拼成一句自然语言。
    public var accessibilitySummary: String {
        var parts: [String] = [MemoTimeLabel.string(for: createdAt)]
        if !tags.isEmpty {
            parts.append("标签 " + tags.joined(separator: "、"))
        }
        parts.append(content.replacingOccurrences(of: "\n", with: " "))
        if commentCount > 0 {
            parts.append("\(commentCount) 条评论")
        }
        if hasAttachment {
            parts.append("含附件")
        }
        if isPinned {
            parts.append("已置顶")
        }
        return parts.joined(separator: "，")
    }

    public var remainder: String {
        var lines = content.split(separator: "\n", omittingEmptySubsequences: false).map(String.init)
        guard !lines.isEmpty else { return "" }
        lines.removeFirst()
        return lines.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
    }
}

/// 复用的 `DateFormatter` 缓存（避免列表滚动与 SwiftUI `body` 每次求值都分配新 `DateFormatter`）。
@MainActor
enum FMDateFormatterCache {
    private static var cache: [String: DateFormatter] = [:]

    static func string(
        from date: Date,
        zhFormat: String,
        enFormat: String,
        language: L10n.SupportedLanguage = L10n.language,
        calendar: Calendar = .current
    ) -> String {
        let format = language == .zhHans ? zhFormat : enFormat
        let localeID = language == .zhHans ? "zh_Hans_CN" : "en_US"
        let tzID = calendar.timeZone.identifier
        let key = "\(localeID)|\(tzID)|\(format)"
        let formatter: DateFormatter
        if let existing = cache[key] {
            formatter = existing
        } else {
            let created = DateFormatter()
            created.locale = Locale(identifier: localeID)
            created.calendar = calendar
            created.timeZone = calendar.timeZone
            created.dateFormat = format
            cache[key] = created
            formatter = created
        }
        return formatter.string(from: date)
    }
}

/// 时间显示。flomo 的规则：今天显示时分，今年显示月日，跨年补年份。
@MainActor
public enum MemoTimeLabel {
    public static func string(
        for date: Date,
        now: Date = .now,
        calendar: Calendar = .current,
        language: L10n.SupportedLanguage = L10n.language
    ) -> String {
        if calendar.isDateInToday(date) {
            return FMDateFormatterCache.string(
                from: date,
                zhFormat: "HH:mm",
                enFormat: "HH:mm",
                language: language,
                calendar: calendar
            )
        }
        if calendar.isDate(date, equalTo: now, toGranularity: .year) {
            return FMDateFormatterCache.string(
                from: date,
                zhFormat: "M月d日",
                enFormat: "MMM d",
                language: language,
                calendar: calendar
            )
        }
        return FMDateFormatterCache.string(
            from: date,
            zhFormat: "yyyy年M月d日",
            enFormat: "MMM d, yyyy",
            language: language,
            calendar: calendar
        )
    }
}
