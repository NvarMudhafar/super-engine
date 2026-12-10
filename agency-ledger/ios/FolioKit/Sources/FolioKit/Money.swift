import Foundation

/// A currency code such as "USD" or "IQD". A plain wrapper rather than an
/// enum, so a currency the server adds later doesn't break older apps.
public struct Currency: RawRepresentable, Codable, Hashable, Sendable, CustomStringConvertible {
    public let rawValue: String

    public init(rawValue: String) { self.rawValue = rawValue }
    public init(_ code: String) { self.rawValue = code }

    public init(from decoder: Decoder) throws {
        rawValue = try decoder.singleValueContainer().decode(String.self)
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        try c.encode(rawValue)
    }

    public var description: String { rawValue }

    public static let USD = Currency("USD")
    public static let IQD = Currency("IQD")

    /// Digits after the point, as the server's shared/domain.ts has them.
    public var decimals: Int {
        ["IQD": 0][rawValue] ?? 2
    }

    /// Written before the amount; the others after it ("12.50 TRY").
    public var symbol: String? {
        ["USD": "$", "EUR": "€", "GBP": "£"][rawValue]
    }
}

/// Money as people read it, the same way the website writes it:
/// "$1,196.00", "−$50.50", "+$244.00", "430,000 IQD", and in Kurdish
/// "430,000 دینار" (Arabic "430,000 دينار"). Western digits (0–9) in every language.
public enum MoneyFormat {
    static let LRI = "\u{2066}", FSI = "\u{2068}", PDI = "\u{2069}"

    public static func string(_ minor: Int?, _ currency: Currency, sign: Bool = false, language: Language = .en) -> String {
        guard let minor else { return "—" }
        let mark = minor < 0 ? "−" : (sign && minor > 0 ? "+" : "")
        let number = digits(abs(minor), decimals: currency.decimals)
        let figure: String
        if let symbol = currency.symbol {
            // U+2060 keeps "−" and "$" together when a line wraps.
            figure = mark + (mark.isEmpty ? "" : "\u{2060}") + symbol + number
        } else {
            figure = mark + number
        }
        guard language != .en else {
            return currency.symbol != nil ? figure : "\(figure) \(currency)"
        }
        // Kurdish and Arabic read right to left: the figure (and its sign) stays
        // one left-to-right piece. Dinars read "دینار" (Arabic "دينار") after the amount.
        if currency.symbol != nil { return LRI + figure + PDI }
        let dinar = language == .ar ? "دينار" : "دینار"
        return currency == .IQD ? "\(LRI)\(figure)\(PDI) \(dinar)" : "\(LRI)\(figure) \(currency)\(PDI)"
    }

    /// 119600 hundredths with 2 decimals → "1,196.00"; with 0 → "1,196".
    static func digits(_ minor: Int, decimals: Int) -> String {
        let whole: Int
        var fraction = ""
        if decimals >= 2 {
            whole = minor / 100
            fraction = "." + String(format: "%02d", minor % 100)
        } else {
            whole = (minor + 50) / 100 // half away from zero, as the website rounds
        }
        let plain = String(whole)
        var grouped = ""
        for (i, ch) in plain.enumerated() {
            if i > 0 && (plain.count - i) % 3 == 0 { grouped.append(",") }
            grouped.append(ch)
        }
        return grouped + fraction
    }

    /// Several currencies side by side, never added together: "$70.00 · 150,000 IQD".
    public static func balances(_ balances: Balances, language: Language = .en, empty: String = "—") -> String {
        let parts = balances.filter { $0.value != 0 }.sorted { $0.key < $1.key }
            .map { string($0.value, Currency($0.key), language: language) }
        return parts.isEmpty ? empty : parts.joined(separator: " · ")
    }

    /// What someone typed ("1,450,000", "99.5") in hundredths, or nil.
    public static func parse(_ text: String) -> Int? {
        let cleaned = text.filter { "0123456789.".contains($0) }
        guard !cleaned.isEmpty, let value = Decimal(string: cleaned) else { return nil }
        var hundredths = value * 100
        var rounded = Decimal()
        NSDecimalRound(&rounded, &hundredths, 0, .plain)
        return NSDecimalNumber(decimal: rounded).intValue
    }
}

/// Dates as the website writes them: "5 Dec 2026", and in Kurdish and Arabic
/// with the month names used in Iraq ("5 کانوونی یەکەم 2026", "5 كانون الأول 2026").
public enum DateFormat {
    static let englishMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    static let kurdishMonths = [
        "کانوونی دووەم", "شوبات", "ئازار", "نیسان", "ئایار", "حوزەیران",
        "تەممووز", "ئاب", "ئەیلوول", "تشرینی یەکەم", "تشرینی دووەم", "کانوونی یەکەم",
    ]
    static let arabicMonths = [
        "كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران",
        "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول",
    ]

    /// "2026-12-05" → "5 Dec 2026" (or "5 Dec" when `short`).
    public static func day(_ iso: String?, short: Bool = false, language: Language = .en) -> String {
        guard let iso, iso.count >= 10 else { return "—" }
        let parts = iso.prefix(10).split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3, (1...12).contains(parts[1]) else { return iso }
        let (year, month, dayOfMonth) = (parts[0], parts[1], parts[2])
        if language != .en {
            let dm = "\(dayOfMonth) \((language == .ar ? arabicMonths : kurdishMonths)[month - 1])"
            return MoneyFormat.FSI + (short ? dm : "\(dm) \(year)") + MoneyFormat.PDI
        }
        let dm = "\(dayOfMonth) \(englishMonths[month - 1])"
        return short ? dm : "\(dm) \(year)"
    }
}
