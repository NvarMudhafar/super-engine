import Foundation

/// Text the server writes (built-in account names, entry descriptions) in
/// the reader's language, by the website's rules (web/lib/labels.ts).
/// Names people typed are left as they are.
public enum Labels {
    static let serviceShort: Set<String> = Set(Service.labels.values)
    static let FSI = "\u{2068}", PDI = "\u{2069}"

    /// A built-in or seeded account name, translated: "Cash box – USD" → "قاسەی USD".
    public static func accountName(_ name: String, _ l: Localizer) -> String {
        guard l.language != .en, !name.isEmpty else { return name }
        if let m = match(#"^Cash box – ([A-Z]{3})$"#, name) { return l.t("Cash box – {currency}", ["currency": m[0]]) }
        if let m = match(#"^Sales – (.+)$"#, name) { return l.t("Sales – {service}", ["service": l.t(m[0])]) }
        if let m = match(#"^Cost of sales – (.+)$"#, name) { return l.t("Cost of sales – {service}", ["service": l.t(m[0])]) }
        return l.t(name)
    }

    /// An entry's description as the system wrote it ("Flight · Received from Hawre"), in the reader's language.
    public static func memo(_ text: String?, _ l: Localizer) -> String {
        guard let text, !text.isEmpty else { return "" }
        guard l.language != .en else { return text }
        let parts = text.components(separatedBy: " · ")
        let transfer = match(#"^T-\d+$"#, parts[0]) != nil
        return parts.enumerated().map { i, part in
            let out = segment(part, transfer: transfer && i == 1, l)
            // Parts in Latin letters (references, names, notes) are isolated so
            // the Kurdish or Arabic parts set the reading order.
            return out.unicodeScalars.contains { (0x0600...0x06FF).contains($0.value) } ? out : FSI + out + PDI
        }.joined(separator: " · ")
    }

    static func segment(_ part: String, transfer: Bool, _ l: Localizer) -> String {
        if serviceShort.contains(part) { return l.t(part) }
        if let m = match(#"^Received from (.+)$"#, part) { return l.t("Received from {name}", ["name": m[0]]) }
        if let m = match(#"^Paid to (.+)$"#, part) { return l.t("Paid to {name}", ["name": m[0]]) }
        if let m = match(#"^Refund on (B-\d+)$"#, part) { return l.t("Refund on {ref}", ["ref": m[0]]) }
        if let m = match(#"^Reversal of (J-\d+) \((.*)\)$"#, part) { return l.t("Reversal of {ref} ({memo})", ["ref": m[0], "memo": memo(m[1], l)]) }
        if let m = match(#"^Reversal of (J-\d+)$"#, part) { return l.t("Reversal of {ref}", ["ref": m[0]]) }
        if let m = match(#"^Booking (B-\d+) edited$"#, part) { return l.t("Booking {ref} edited", ["ref": m[0]]) }
        if let m = match(#"^Booking (B-\d+) voided: (.*)$"#, part) { return l.t("Booking {ref} deleted: {reason}", ["ref": m[0], "reason": l.t(m[1])]) }
        if let m = match(#"^([RPET]-\d+) voided: (.*)$"#, part) { return l.t("{ref} deleted: {reason}", ["ref": m[0], "reason": l.t(m[1])]) }
        if transfer, let m = match(#"^(.+) → (.+)$"#, part) {
            // A transfer between two accounts, not a route: the arrow reads the other way right to left.
            return "\(FSI)\(accountName(m[0], l))\(PDI) ← \(FSI)\(accountName(m[1], l))\(PDI)"
        }
        if let m = match(#"^Exchange shop at ([\d.,]+)$"#, part) { return l.t("Exchange shop at {rate}", ["rate": m[0]]) }
        if let m = match(#"^Paid in USD at ([\d.,]+)$"#, part) { return l.t("Paid in USD at {rate}", ["rate": m[0]]) }
        if let m = match(#"^At ([\d.,]+)$"#, part) { return l.t("At {rate}", ["rate": m[0]]) }
        return accountName(part, l)
    }

    /// The capture groups of `pattern` in `text`, or nil when it doesn't match.
    static func match(_ pattern: String, _ text: String) -> [String]? {
        guard let re = try? NSRegularExpression(pattern: pattern),
              let m = re.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) else { return nil }
        return (1..<max(1, m.numberOfRanges)).map { i in
            Range(m.range(at: i), in: text).map { String(text[$0]) } ?? ""
        }
    }
}
