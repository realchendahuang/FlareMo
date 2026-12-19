import Foundation

/// 今日回顾卡片被选中的原因：往年今日或年龄阶梯。
public enum TodayReviewReason: Codable, Sendable, Hashable {
    case years(Int)
    case ladder(days: Int)

    private enum CodingKeys: String, CodingKey {
        case type
        case years
        case days
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let type = try container.decode(String.self, forKey: .type)
        switch type {
        case "years":
            self = .years(try container.decode(Int.self, forKey: .years))
        default:
            self = .ladder(days: try container.decodeIfPresent(Int.self, forKey: .days) ?? 7)
        }
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        switch self {
        case let .years(years):
            try container.encode("years", forKey: .type)
            try container.encode(years, forKey: .years)
        case let .ladder(days):
            try container.encode("ladder", forKey: .type)
            try container.encode(days, forKey: .days)
        }
    }

    public var label: String {
        switch self {
        case let .years(years):
            return years == 1 ? "1 年前今天" : "\(years) 年前今天"
        case let .ladder(days):
            if days < 14 { return "\(max(1, days)) 天前" }
            if days < 60 { return "\(max(2, Int((Double(days) / 7.0).rounded()))) 周前" }
            return "\(max(2, Int((Double(days) / 30.0).rounded()))) 个月前"
        }
    }
}

/// 服务端 `/api/app/review/today` 返回的单条回顾记录 DTO。
public struct ReviewMemoDTO: Codable, Sendable, Hashable {
    public var name: String
    public var id: String
    public var content: String
    public var pinned: Bool
    public var payload: MemoPayload
    public var createTime: String
    public var commentCount: Int?

    public init(
        name: String,
        id: String,
        content: String,
        pinned: Bool = false,
        payload: MemoPayload = .empty,
        createTime: String,
        commentCount: Int? = nil
    ) {
        self.name = name
        self.id = id
        self.content = content
        self.pinned = pinned
        self.payload = payload
        self.createTime = createTime
        self.commentCount = commentCount
    }
}

/// 今日回顾响应项。
public struct TodayReviewItem: Codable, Sendable, Hashable, Identifiable {
    public var memo: ReviewMemoDTO
    public var reason: TodayReviewReason
    public var reviewed: Bool

    public var id: String { memo.id }

    public init(memo: ReviewMemoDTO, reason: TodayReviewReason, reviewed: Bool = false) {
        self.memo = memo
        self.reason = reason
        self.reviewed = reviewed
    }
}

/// `GET /api/app/review/today` 响应体。
public struct TodayReviewResponse: Codable, Sendable, Hashable {
    public var date: String
    public var items: [TodayReviewItem]

    public init(date: String, items: [TodayReviewItem]) {
        self.date = date
        self.items = items
    }
}

/// `POST /api/app/review/marks` 动作枚举。
public enum ReviewMarkAction: String, Codable, Sendable, Hashable {
    case reviewed
    case mute
    case unmute
}

/// 本地离线今日回顾挑选器（断网或未连接实例时的确定性降级）。
///
/// 规则对齐服务端今日回顾（`docs/native-clients.md` / `DECISIONS.md`）：
/// - 整叠最多 7 条；
/// - 往年今日优先，再按年龄阶梯（7 / 21 / 60 / 150 / 300 天）各取一条最接近的；
/// - 跳过今天与昨天写的记录（未满 2 天不算回顾），跳过已归档/已删除/不再回顾的记录；
/// - 同一天结果确定，刷新不跳变。
public enum LocalReviewDeckBuilder {
    public static let maxItems = 7
    private static let ladderTargets = [7, 21, 60, 150, 300]

    public static func build(
        from memos: [Memo],
        today: Date = .now,
        calendar: Calendar = .current,
        reviewedIDs: Set<String> = [],
        mutedIDs: Set<String> = []
    ) -> [TodayReviewItem] {
        let startOfToday = calendar.startOfDay(for: today)
        let todayComponents = calendar.dateComponents([.year, .month, .day], from: startOfToday)

        let candidates: [(memo: Memo, daysAgo: Int, sameMonthDayYears: Int?)] = memos.compactMap { memo in
            guard memo.status == .normal, memo.deletedAt == nil, !mutedIDs.contains(memo.id) else {
                return nil
            }
            let memoDay = calendar.startOfDay(for: memo.createdAt.date)
            let days = calendar.dateComponents([.day], from: memoDay, to: startOfToday).day ?? 0
            guard days >= 2 else { return nil }

            let comps = calendar.dateComponents([.year, .month, .day], from: memoDay)
            var yearsBack: Int?
            if comps.month == todayComponents.month,
               comps.day == todayComponents.day,
               let y = comps.year, let ty = todayComponents.year, ty > y
            {
                yearsBack = ty - y
            }
            return (memo, days, yearsBack)
        }

        guard !candidates.isEmpty else { return [] }

        var picked: [TodayReviewItem] = []
        var usedIDs: Set<String> = []

        // 1. 往年今日优先（按从近到远，再按 id 确定性排序）
        let onThisDay = candidates
            .filter { $0.sameMonthDayYears != nil }
            .sorted {
                if $0.sameMonthDayYears != $1.sameMonthDayYears {
                    return ($0.sameMonthDayYears ?? 0) < ($1.sameMonthDayYears ?? 0)
                }
                return $0.memo.id < $1.memo.id
            }

        for entry in onThisDay {
            guard picked.count < maxItems else { break }
            guard usedIDs.insert(entry.memo.id).inserted else { continue }
            picked.append(makeItem(entry.memo, reason: .years(entry.sameMonthDayYears ?? 1), reviewedIDs: reviewedIDs))
        }

        // 2. 年龄阶梯：为每个目标天数挑最接近且尚未选中的一条
        for target in ladderTargets {
            guard picked.count < maxItems else { break }
            let best = candidates
                .filter { !usedIDs.contains($0.memo.id) }
                .min { lhs, rhs in
                    let dl = abs(lhs.daysAgo - target)
                    let dr = abs(rhs.daysAgo - target)
                    if dl != dr { return dl < dr }
                    return lhs.memo.id < rhs.memo.id
                }
            if let best {
                usedIDs.insert(best.memo.id)
                picked.append(makeItem(best.memo, reason: .ladder(days: best.daysAgo), reviewedIDs: reviewedIDs))
            }
        }

        return picked
    }

    private static func makeItem(_ memo: Memo, reason: TodayReviewReason, reviewedIDs: Set<String>) -> TodayReviewItem {
        TodayReviewItem(
            memo: ReviewMemoDTO(
                name: memo.id.hasPrefix("memos/") ? memo.id : "memos/\(memo.id)",
                id: memo.id,
                content: memo.content,
                pinned: memo.pinned,
                payload: memo.payload,
                createTime: memo.createdAt.string,
                commentCount: nil
            ),
            reason: reason,
            reviewed: reviewedIDs.contains(memo.id)
        )
    }

    /// 格式化本地日期 `YYYY-MM-DD`。
    public static func localDateString(_ date: Date = .now, calendar: Calendar = .current) -> String {
        let comps = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", comps.year ?? 2026, comps.month ?? 1, comps.day ?? 1)
    }
}
