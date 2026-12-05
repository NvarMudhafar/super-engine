import Foundation

public enum Language: String, CaseIterable, Sendable {
    case en
    case ckb

    public var isRightToLeft: Bool { self == .ckb }
    /// For the language switch: each in its own language.
    public var name: String { self == .en ? "English" : "کوردی" }
}

/// The website's own dictionary, shared: English text is the key, the
/// Kurdish (Sorani) is in Resources/ckb.json, written from web/lib/ckb.ts by
/// `npm run ios:strings`. One translation for both, one review by a native
/// speaker for both.
public struct Localizer: Sendable {
    public let language: Language
    let table: [String: String]

    public init(language: Language, table: [String: String]) {
        self.language = language
        self.table = table
    }

    public static func load(_ language: Language) -> Localizer {
        Localizer(language: language, table: language == .ckb ? kurdish : [:])
    }

    /// The bundled Kurdish dictionary.
    public static let kurdish: [String: String] = {
        guard let url = Bundle.module.url(forResource: "ckb", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let table = try? JSONDecoder().decode([String: String].self, from: data)
        else { return [:] }
        return table
    }()

    /// `t("Paid so far: {paid}", ["paid": "$40.00"])`. Unknown text is shown
    /// as it is, so a missing translation shows English instead of nothing.
    public func t(_ key: String, _ vars: [String: CustomStringConvertible] = [:]) -> String {
        fill(lookup(key), vars)
    }

    /// English needs a plural; Kurdish keeps the noun singular after a number.
    public func tp(_ one: String, _ other: String, _ n: Int, _ vars: [String: CustomStringConvertible] = [:]) -> String {
        var all = vars
        all["n"] = n
        return t(n == 1 ? one : other, all)
    }

    // The same rules as the website's t() (web/lib/i18n.tsx): in Kurdish,
    // references like "B-{n}", "${price}" and "{pct}%" stay one left-to-right
    // piece, and filled-in values that aren't plain numbers are isolated so
    // Latin names don't jumble the sentence.
    func lookup(_ key: String) -> String {
        guard language == .ckb, let text = table[key] else { return key }
        guard let pattern = try? NSRegularExpression(pattern: #"\b[A-Z]-\{\w+\}|\$\{\w+\}|\{\w+\}%"#) else { return text }
        var out = text
        for match in pattern.matches(in: text, range: NSRange(text.startIndex..., in: text)).reversed() {
            guard let range = Range(match.range, in: out) else { continue }
            out.replaceSubrange(range, with: MoneyFormat.LRI + String(out[range]) + MoneyFormat.PDI)
        }
        return out
    }

    func fill(_ text: String, _ vars: [String: CustomStringConvertible]) -> String {
        guard !vars.isEmpty, let pattern = try? NSRegularExpression(pattern: #"\{(\w+)\}"#) else { return text }
        var out = text
        for match in pattern.matches(in: text, range: NSRange(text.startIndex..., in: text)).reversed() {
            guard let whole = Range(match.range, in: out), let nameRange = Range(match.range(at: 1), in: out),
                  let value = vars[String(out[nameRange])] else { continue }
            let v = value.description
            let isolate = language == .ckb && v.contains { !$0.isNumber && !$0.isWhitespace }
            out.replaceSubrange(whole, with: isolate ? MoneyFormat.FSI + v + MoneyFormat.PDI : v)
        }
        return out
    }
}
