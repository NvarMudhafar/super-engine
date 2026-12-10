import Foundation

/// Exchange rates the way the website works with them (web/lib/format.ts),
/// so a payment or a profit comes out the same to the dinar on both.
///
/// Rates are units of each currency per 1 US dollar ("IQD": 1460). People
/// quote a pair as 1 of the stronger currency in the weaker one:
/// "1 USD = 1,460 IQD", never 0.000685.
public enum Exchange {
    public struct Pair: Equatable, Sendable {
        /// The stronger currency: "1 USD = …".
        public let major: Currency
        /// The weaker one: "… 1,460 IQD".
        public let minor: Currency
        /// Units of `minor` per 1 `major`; 0 when a rate is missing.
        public let rate: Double
    }

    static func perUSD(_ c: Currency, _ rates: Rates) -> Double {
        c == .USD ? (rates["USD"] ?? 1) : (rates[c.rawValue] ?? 0)
    }

    public static func pair(_ a: Currency, _ b: Currency, rates: Rates) -> Pair {
        let ra = perUSD(a, rates), rb = perUSD(b, rates)
        let (major, minor) = ra <= rb ? (a, b) : (b, a)
        let rate = ra > 0 && rb > 0 ? perUSD(minor, rates) / perUSD(major, rates) : 0
        return Pair(major: major, minor: minor, rate: rate)
    }

    /// Hundredths of `from` in hundredths of `to`, at a quoted major→minor rate,
    /// rounded to what `to` uses (whole dinars).
    public static func convert(_ amount: Int, from: Currency, to: Currency, major: Currency, rate: Double) -> Int {
        if from == to || rate == 0 { return amount }
        let raw = from == major ? Double(amount) * rate : Double(amount) / rate
        return roundTo(raw, to)
    }

    /// A value in the base currency, or nil when a rate is missing.
    public static func toBase(_ amount: Int, _ currency: Currency, base: Currency, rates: Rates) -> Int? {
        if currency == base { return amount }
        let from = perUSD(currency, rates), to = perUSD(base, rates)
        guard from > 0, to > 0 else { return nil }
        return Int(jsRound(Double(amount) * to / from))
    }

    /// Hundredths rounded to the currency's own steps: whole dinars for IQD.
    public static func roundTo(_ hundredths: Double, _ currency: Currency) -> Int {
        let step = 100 / pow(10, Double(currency.decimals))
        return Int(jsRound(hundredths / step) * step)
    }

    /// JavaScript's Math.round (halves go up, also below zero), so totals match the website's.
    static func jsRound(_ x: Double) -> Double { (x + 0.5).rounded(.down) }

    /// "1,460", "36.5", "0.857143": as many digits as the size of the rate needs.
    public static func rateText(_ rate: Double) -> String {
        guard rate > 0 else { return "—" }
        let digits = rate >= 100 ? 0 : rate >= 1 ? 4 : 6
        let f = NumberFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.numberStyle = .decimal
        f.usesGroupingSeparator = true
        f.groupingSeparator = ","
        f.groupingSize = 3
        f.minimumFractionDigits = 0
        f.maximumFractionDigits = digits
        f.roundingMode = .halfUp // as Intl.NumberFormat rounds
        return f.string(from: NSNumber(value: rate)) ?? String(rate)
    }

    /// "1 USD = 1,460 IQD"; in Kurdish "1 دۆلار = 1,460 دینار", in Arabic "1 دولار = 1,460 دينار".
    public static func usdRate(_ currency: Currency, _ rate: Double, language: Language) -> String {
        switch language {
        case .en: "1 USD = \(rateText(rate)) \(currency)"
        case .ckb: "1 دۆلار = \(rateText(rate)) \(currency == .IQD ? "دینار" : currency.rawValue)"
        case .ar: "1 دولار = \(rateText(rate)) \(currency == .IQD ? "دينار" : currency.rawValue)"
        }
    }

    /// What someone typed as a rate ("1,460", "36.5"), or nil.
    public static func parseRate(_ text: String) -> Double? {
        let cleaned = text.replacingOccurrences(of: ",", with: "").trimmingCharacters(in: .whitespaces)
        guard let value = Double(cleaned), value > 0, value.isFinite else { return nil }
        return value
    }
}
