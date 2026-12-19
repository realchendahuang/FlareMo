import Foundation

/// 从 Markdown 正文中提取 `#标签`（不含 `#`），顺序按首次出现去重。
///
/// 规则与 `FlareMoMarkdown/FMInlineScanner` 及 Web 端 `TAG_PATTERN` 一致：
/// - 字符集：`[\p{L}\p{N}_\-/]`；
/// - `#` 前不能紧邻标签字符（避免把 `v1.2#12` 或 URL 锚点误判成标签）；
/// - 跳过围栏代码块（`` ``` `` / `~~~`）、行内代码（`` `...` ``）与 Markdown 链接目标；
/// - 去掉尾部斜杠（`#工作/` → `工作`）。
public enum MemoTagExtractor {
    public static func extract(from content: String) -> [String] {
        guard content.contains("#") else { return [] }
        let scalars = Array(content.unicodeScalars)
        let count = scalars.count
        var result: [String] = []
        var seen: Set<String> = []

        var lineStart = 0
        var activeFenceChar: UInt32?
        var activeFenceLen = 0

        while lineStart < count {
            var newline = lineStart
            while newline < count, scalars[newline].value != 10 { newline += 1 }
            var lineEnd = newline
            if lineEnd > lineStart, scalars[lineEnd - 1].value == 13 { lineEnd -= 1 }

            if let fenceChar = activeFenceChar {
                if isClosingFence(scalars, lineStart: lineStart, lineEnd: lineEnd, char: fenceChar, minLen: activeFenceLen) {
                    activeFenceChar = nil
                    activeFenceLen = 0
                }
            } else if let opening = openingFence(scalars, lineStart: lineStart, lineEnd: lineEnd) {
                activeFenceChar = opening.char
                activeFenceLen = opening.length
            } else {
                scanLine(scalars, from: lineStart, to: lineEnd, seen: &seen, result: &result)
            }

            lineStart = newline + 1
        }
        return result
    }

    private static func scanLine(
        _ scalars: [Unicode.Scalar],
        from start: Int,
        to end: Int,
        seen: inout Set<String>,
        result: inout [String]
    ) {
        var i = start
        // 跳过行首标题 `# `（至多 3 空格缩进 + 1~6 个 `#` + 空白）。
        var indent = 0
        while i < end, indent < 3, scalars[i].value == 32 {
            i += 1
            indent += 1
        }
        if i < end, scalars[i].value == 35 {
            var run = 0
            while i + run < end, scalars[i + run].value == 35 { run += 1 }
            if run <= 6, i + run < end, (scalars[i + run].value == 32 || scalars[i + run].value == 9) {
                i += run + 1
            }
        }

        while i < end {
            let v = scalars[i].value
            // 反斜杠转义
            if v == 92 {
                i += (i + 1 < end) ? 2 : 1
                continue
            }
            // 行内代码 span
            if v == 96 {
                var run = 0
                while i + run < end, scalars[i + run].value == 96 { run += 1 }
                var j = i + run
                var closed = false
                while j < end {
                    if scalars[j].value == 96 {
                        var closeRun = 0
                        while j + closeRun < end, scalars[j + closeRun].value == 96 { closeRun += 1 }
                        if closeRun == run {
                            i = j + closeRun
                            closed = true
                            break
                        }
                        j += closeRun
                    } else {
                        j += 1
                    }
                }
                if !closed { i += run }
                continue
            }
            // 链接 `[text](url)`：跳过整段，避免 URL fragment `#section` 被当成标签
            if v == 91 {
                if let closeBracket = indexOf(93, in: scalars, from: i + 1, to: end),
                   closeBracket + 1 < end,
                   scalars[closeBracket + 1].value == 40,
                   let closeParen = indexOf(41, in: scalars, from: closeBracket + 2, to: end)
                {
                    i = closeParen + 1
                    continue
                }
            }
            // 标签 `#name`
            if v == 35 {
                let prevIsBoundary = i == start || !isTagBoundaryBlocking(scalars[i - 1])
                if prevIsBoundary, i + 1 < end, isTagScalar(scalars[i + 1]) {
                    var j = i + 1
                    while j < end, isTagScalar(scalars[j]) { j += 1 }
                    var tagEnd = j
                    while tagEnd > i + 1, scalars[tagEnd - 1].value == 47 { tagEnd -= 1 }
                    if tagEnd > i + 1 {
                        let name = String(String.UnicodeScalarView(scalars[(i + 1)..<tagEnd]))
                        if seen.insert(name).inserted {
                            result.append(name)
                        }
                    }
                    i = j
                    continue
                }
            }
            i += 1
        }
    }

    private static func openingFence(
        _ scalars: [Unicode.Scalar],
        lineStart: Int,
        lineEnd: Int
    ) -> (char: UInt32, length: Int)? {
        var pos = lineStart
        var indent = 0
        while pos < lineEnd, indent < 3, scalars[pos].value == 32 {
            pos += 1
            indent += 1
        }
        guard pos < lineEnd else { return nil }
        let ch = scalars[pos].value
        guard ch == 96 || ch == 126 else { return nil }
        var run = 0
        while pos + run < lineEnd, scalars[pos + run].value == ch { run += 1 }
        guard run >= 3 else { return nil }
        if ch == 96 {
            var k = pos + run
            while k < lineEnd {
                if scalars[k].value == 96 { return nil }
                k += 1
            }
        }
        return (ch, run)
    }

    private static func isClosingFence(
        _ scalars: [Unicode.Scalar],
        lineStart: Int,
        lineEnd: Int,
        char: UInt32,
        minLen: Int
    ) -> Bool {
        var pos = lineStart
        var indent = 0
        while pos < lineEnd, indent < 3, scalars[pos].value == 32 {
            pos += 1
            indent += 1
        }
        guard pos < lineEnd, scalars[pos].value == char else { return false }
        var run = 0
        while pos + run < lineEnd, scalars[pos + run].value == char { run += 1 }
        guard run >= minLen else { return false }
        var k = pos + run
        while k < lineEnd {
            let v = scalars[k].value
            if v != 32 && v != 9 && v != 13 { return false }
            k += 1
        }
        return true
    }

    private static func indexOf(_ value: UInt32, in scalars: [Unicode.Scalar], from start: Int, to end: Int) -> Int? {
        var i = start
        while i < end {
            if scalars[i].value == value { return i }
            i += 1
        }
        return nil
    }

    private static func isTagScalar(_ scalar: Unicode.Scalar) -> Bool {
        let v = scalar.value
        if v < 128 {
            return (v >= 97 && v <= 122)
                || (v >= 65 && v <= 90)
                || (v >= 48 && v <= 57)
                || v == 95 || v == 45 || v == 47
        }
        return scalar.properties.isAlphabetic || scalar.properties.numericType != nil
    }

    private static func isTagBoundaryBlocking(_ scalar: Unicode.Scalar) -> Bool {
        // 避免 URL `#anchor`、邮箱、颜色 `#fff`（如果前接 `:` 视情况；这里与 FMInlineScanner 对齐：标签字符与 `:`/`.`/`/`）
        isTagScalar(scalar) || scalar.value == 35 /* # */
    }

    // MARK: - 渲染辅助：剥离末尾纯标签行（避免卡片正文与底部标签胶囊重复展示）

    /// 卡片/回顾展示正文时，若末尾是一行或多行仅含 `#tag` 与空白的行（且前面还有实质内容），
    /// 剥离末尾纯标签行；若整条记录本身只有标签则保留原样，避免空白卡片。
    public static func strippingTrailingTagOnlyLines(from content: String) -> String {
        let lines = content.split(separator: "\n", omittingEmptySubsequences: false).map(String.init)
        guard lines.count > 1 else { return content }

        var end = lines.count
        var strippedAnyTagLine = false
        while end > 0 {
            let candidate = lines[end - 1].trimmingCharacters(in: .whitespacesAndNewlines)
            if candidate.isEmpty {
                end -= 1
                continue
            }
            if isTagOnlyLine(candidate) {
                end -= 1
                strippedAnyTagLine = true
                continue
            }
            break
        }

        guard strippedAnyTagLine, end > 0 else { return content }
        return lines[0..<end].joined(separator: "\n")
    }

    private static func isTagOnlyLine(_ trimmedLine: String) -> Bool {
        guard !trimmedLine.isEmpty else { return false }
        let tokens = trimmedLine.split(whereSeparator: { $0.isWhitespace })
        guard !tokens.isEmpty else { return false }
        for token in tokens {
            guard token.hasPrefix("#"), token.count > 1 else { return false }
            let body = token.dropFirst()
            // 必须是合法标签字符且不能全为 `/`
            var hasNonSlash = false
            for scalar in body.unicodeScalars {
                guard isTagScalar(scalar) else { return false }
                if scalar.value != 47 { hasNonSlash = true }
            }
            guard hasNonSlash else { return false }
        }
        return true
    }

    // MARK: - 待办勾选：翻转第 index 个 Markdown 任务项（跳过代码块与引用行）

    /// 翻转正文里第 `targetIndex` 个顶层待办列表项（`- [ ]` / `* [x]` / `+ [X]`，0-based）。
    /// 跳过围栏代码块，保持原文其余字符与换行完全不变；找不到时返回 nil。
    public static func togglingTodo(in content: String, at targetIndex: Int) -> String? {
        guard targetIndex >= 0 else { return nil }
        var lines = content.split(separator: "\n", omittingEmptySubsequences: false).map(String.init)
        var activeFenceChar: Character?
        var activeFenceLen = 0
        var todoCount = 0

        for i in lines.indices {
            let line = lines[i]
            let trimmedLeading = line.drop(while: { $0 == " " || $0 == "\t" })
            if let fence = activeFenceChar {
                let run = trimmedLeading.prefix(while: { $0 == fence }).count
                if run >= activeFenceLen && trimmedLeading.dropFirst(run).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    activeFenceChar = nil
                    activeFenceLen = 0
                }
                continue
            }
            if let first = trimmedLeading.first, first == "`" || first == "~" {
                let run = trimmedLeading.prefix(while: { $0 == first }).count
                if run >= 3 {
                    activeFenceChar = first
                    activeFenceLen = run
                    continue
                }
            }

            if let updated = toggleTodoLine(line, matched: {
                let isTarget = todoCount == targetIndex
                todoCount += 1
                return isTarget
            }) {
                lines[i] = updated
                return lines.joined(separator: "\n")
            }
        }
        return nil
    }

    private static func toggleTodoLine(_ line: String, matched: () -> Bool) -> String? {
        // 匹配 `^\s{0,3}[-*+]\s+\[([ xX])\](\s|$)`
        var idx = line.startIndex
        var leadingSpaces = 0
        while idx < line.endIndex, line[idx] == " ", leadingSpaces < 3 {
            idx = line.index(after: idx)
            leadingSpaces += 1
        }
        guard idx < line.endIndex, ["-", "*", "+"].contains(line[idx]) else { return nil }
        idx = line.index(after: idx)
        let spaceStart = idx
        while idx < line.endIndex, line[idx] == " " || line[idx] == "\t" {
            idx = line.index(after: idx)
        }
        guard idx > spaceStart, idx < line.endIndex, line[idx] == "[" else { return nil }
        let markIndex = line.index(after: idx)
        guard markIndex < line.endIndex else { return nil }
        let mark = line[markIndex]
        guard mark == " " || mark == "x" || mark == "X" else { return nil }
        let closeBracket = line.index(after: markIndex)
        guard closeBracket < line.endIndex, line[closeBracket] == "]" else { return nil }
        let afterClose = line.index(after: closeBracket)
        if afterClose < line.endIndex, line[afterClose] != " " && line[afterClose] != "\t" {
            return nil
        }

        guard matched() else { return nil }
        let replacement = (mark == " ") ? "x" : " "
        var copy = line
        copy.replaceSubrange(markIndex...markIndex, with: replacement)
        return copy
    }
}
