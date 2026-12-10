import Testing
@testable import FolioKit

// The same amounts and dates as the website shows them (web/lib/format.ts).
@Suite struct MoneyFormatTests {
    @Test func dollarsAndOtherSymbols() {
        #expect(MoneyFormat.string(119_600, .USD) == "$1,196.00")
        #expect(MoneyFormat.string(5, .USD) == "$0.05")
        #expect(MoneyFormat.string(-5_050, .USD) == "−\u{2060}$50.50")
        #expect(MoneyFormat.string(24_400, .USD, sign: true) == "+\u{2060}$244.00")
        #expect(MoneyFormat.string(0, .USD, sign: true) == "$0.00")
        #expect(MoneyFormat.string(2_000, Currency("EUR")) == "€20.00")
        #expect(MoneyFormat.string(nil, .USD) == "—")
    }

    @Test func dinarsHaveNoDecimalsAndComeAfter() {
        #expect(MoneyFormat.string(43_000_000, .IQD) == "430,000 IQD")
        #expect(MoneyFormat.string(146_000_000_00, .IQD) == "146,000,000 IQD")
        #expect(MoneyFormat.string(1_250, Currency("TRY")) == "12.50 TRY")
    }

    @Test func kurdishKeepsTheFigureLeftToRight() {
        #expect(MoneyFormat.string(43_000_000, .IQD, language: .ckb) == "\u{2066}430,000\u{2069} دینار")
        #expect(MoneyFormat.string(119_600, .USD, language: .ckb) == "\u{2066}$1,196.00\u{2069}")
        #expect(MoneyFormat.string(1_250, Currency("TRY"), language: .ckb) == "\u{2066}12.50 TRY\u{2069}")
    }

    @Test func balancesSideBySideNeverAdded() {
        #expect(MoneyFormat.balances(["USD": 7_000, "IQD": 15_000_000]) == "150,000 IQD · $70.00")
        #expect(MoneyFormat.balances(["USD": 0]) == "—")
    }

    @Test func parsingWhatPeopleType() {
        #expect(MoneyFormat.parse("1,450,000") == 145_000_000)
        #expect(MoneyFormat.parse("99.5") == 9_950)
        #expect(MoneyFormat.parse("12.345") == 1_235)
        #expect(MoneyFormat.parse("") == nil)
        #expect(MoneyFormat.parse("abc") == nil)
    }

    @Test func dates() {
        #expect(DateFormat.day("2026-12-05") == "5 Dec 2026")
        #expect(DateFormat.day("2026-12-05", short: true) == "5 Dec")
        #expect(DateFormat.day("2026-01-31T10:00:00Z") == "31 Jan 2026")
        #expect(DateFormat.day("2026-12-05", language: .ckb) == "\u{2068}5 کانوونی یەکەم 2026\u{2069}")
        #expect(DateFormat.day(nil) == "—")
    }
}

@Suite struct LocalizerTests {
    @Test func theWebsitesDictionaryIsBundled() {
        #expect(Localizer.kurdish.count > 800)
        #expect(Localizer.kurdish["Folio"] == "فۆلیۆ")
    }

    @Test func translatesAndFillsIn() {
        let ckb = Localizer.load(.ckb)
        let en = Localizer.load(.en)
        #expect(en.t("Sign in") == "Sign in")
        #expect(ckb.t("Sign in") == Localizer.kurdish["Sign in"])
        #expect(ckb.t("Not in the dictionary") == "Not in the dictionary")
        #expect(en.t("Hello {name}. You signed in with a temporary password. Choose your own to continue: only you will know it.", ["name": "Dana"]).hasPrefix("Hello Dana."))
        // Latin names inside Kurdish text are isolated; plain numbers aren't.
        let filled = ckb.t("Last used {when}", ["when": "5 Dec"])
        #expect(filled.contains("\u{2068}5 Dec\u{2069}"))
        #expect(en.tp("{n} booking", "{n} bookings", 1) == "1 booking")
        #expect(en.tp("{n} booking", "{n} bookings", 3) == "3 bookings")
        #expect(Language.ckb.isRightToLeft && !Language.en.isRightToLeft)
        #expect(Language.ar.isRightToLeft)
    }
}

@Suite struct ArabicTests {
    @Test func theArabicDictionaryIsBundled() {
        #expect(Localizer.arabic.count == Localizer.kurdish.count)
        #expect(Localizer.arabic["Folio"] == "فوليو")
        let ar = Localizer.load(.ar)
        #expect(ar.t("Customers") == "الزبائن")
        #expect(ar.t("Not in the dictionary") == "Not in the dictionary")
    }

    @Test func dinarsDatesAndRatesTheIraqiWay() {
        #expect(MoneyFormat.string(43_000_000, .IQD, language: .ar) == "\u{2066}430,000\u{2069} دينار")
        #expect(MoneyFormat.string(119_600, .USD, language: .ar) == "\u{2066}$1,196.00\u{2069}")
        #expect(DateFormat.day("2026-12-05", language: .ar) == "\u{2068}5 كانون الأول 2026\u{2069}")
        #expect(DateFormat.day("2026-02-01", short: true, language: .ar) == "\u{2068}1 شباط\u{2069}")
        #expect(Exchange.usdRate(.IQD, 1460, language: .ar) == "1 دولار = 1,460 دينار")
    }
}
