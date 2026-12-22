import Foundation

/// An invoice, receipt or statement, worded and laid out as the website
/// prints it (web/pages/Print.tsx), ready for the app to draw as a PDF. All
/// text is final: translated, with amounts and dates written out.
public struct PrintedDocument: Sendable {
    public struct PartyBlock: Sendable {
        public let kicker: String
        public let name: String
        public let contact: String?
    }

    public struct Column: Sendable {
        public let title: String
        public let numeric: Bool
        /// Share of the width.
        public let weight: Double
    }

    public struct Row: Sendable {
        public let cells: [String]
        /// Smaller lines under the first cell (passengers, reference, dates).
        public let details: [String]
        /// "Balance at the start" and other in-between rows.
        public let subtle: Bool

        public init(cells: [String], details: [String] = [], subtle: Bool = false) {
            self.cells = cells
            self.details = details
            self.subtle = subtle
        }
    }

    public struct Table: Sendable {
        public let heading: String?
        public let columns: [Column]
        public let rows: [Row]
        public let footer: Row?
    }

    /// "Received from: Hawre" on a receipt.
    public struct Field: Sendable {
        public let label: String
        public let value: String
    }

    public enum Block: Sendable {
        case table(Table)
        case fields([Field])
        case text(String)
    }

    /// What the file is called when shared: "Invoice B-12".
    public let fileName: String
    public let language: Language
    public let agencyName: String
    public let agencyLines: [String]
    /// "INVOICE", "RECEIPT", "STATEMENT".
    public let title: String
    public let meta: [String]
    public let party: PartyBlock?
    public let blocks: [Block]
    /// The final amount, on the apricot fill.
    public let total: Field?
    public let note: String?
    public let signatures: [String]
    public let credit: String
    /// The agency's highlight colour (0xRRGGBB), for the total and the fold.
    public var accent: UInt32 = Documents.apricot
    /// The folded corner at the top of the first page.
    public var folded = true
}

public enum Documents {
    /// Folio's apricot, unless the agency picked its own colour.
    public static let apricot: UInt32 = 0xF0956A

    /// The agency's highlight colour from "#RRGGBB", or Folio's apricot.
    public static func accent(_ c: Company) -> UInt32 {
        guard let hex = c.docAccent, hex.count == 7, hex.hasPrefix("#"), let v = UInt32(hex.dropFirst(), radix: 16) else { return apricot }
        return v
    }

    static func agency(_ c: Company) -> (String, [String]) {
        var lines: [String] = []
        let place = [c.address, c.city].compactMap { $0?.isEmpty == false ? $0 : nil }.joined(separator: ", ")
        // Isolated, so an English address keeps its order in a Kurdish document.
        if !place.isEmpty { lines.append("\u{2068}\(place)\u{2069}") }
        let contact = [c.phone, c.email].compactMap { $0?.isEmpty == false ? ltr($0!) : nil }.joined(separator: " · ")
        if !contact.isEmpty { lines.append(contact) }
        return (c.name, lines)
    }

    /// Phone numbers and emails stay left to right inside Kurdish text.
    static func ltr(_ s: String) -> String { "\u{2066}\(s)\u{2069}" }

    /// The picture inside a `data:image/…;base64,…` URL, as the server stores
    /// the agency's logo. Nil for anything else.
    public static func imageData(fromDataURL url: String) -> Data? {
        guard url.hasPrefix("data:image/"), let comma = url.firstIndex(of: ","),
              url[..<comma].hasSuffix(";base64") else { return nil }
        return Data(base64Encoded: String(url[url.index(after: comma)...]))
    }

    // MARK: Invoice

    public static func invoice(_ d: BookingDetail, company: Company, _ l: Localizer) -> PrintedDocument {
        let b = d.booking
        let lang = l.language
        let money = { (v: Int, c: Currency) in MoneyFormat.string(v, c, language: lang) }
        let date = { (iso: String?) in DateFormat.day(iso, language: lang) }
        let ref = "B-\(b.number)"
        let service = l.t(Service.label(b.service))
        var details: [String] = []
        let pax = (b.passengers ?? "").split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        if !pax.isEmpty { details.append(l.t("Passengers: {names}", ["names": pax.joined(separator: ", ")])) }
        if let r = b.reference, !r.isEmpty { details.append(l.t("Reference: {ref}", ["ref": r])) }
        if b.travelDate != nil || b.returnDate != nil {
            details.append(l.t("Travel: {date}", ["date": date(b.travelDate)]) + (b.returnDate.map { " – \(date($0))" } ?? ""))
        }
        var rows = [PrintedDocument.Row(cells: [service + (b.description.map { $0.isEmpty ? "" : " — \($0)" } ?? ""), money(b.price, b.priceCurrency)], details: details)]
        // A line for each thing sold, as the website prints it.
        if let items = d.items, !items.isEmpty {
            rows = items.enumerated().map { n, item in
                var more: [String] = []
                let currency = item.priceCurrency ?? b.priceCurrency
                if item.count > 1 { more.append("\(item.count) × \(money(item.price / item.count, currency))") }
                // Each item's own travellers (two tickets can be for two people).
                let own = (item.passengers ?? "").split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
                let who = item.passengers == nil && n == 0 ? pax : own
                if !who.isEmpty { more.append(l.t("Passengers: {names}", ["names": who.joined(separator: ", ")])) }
                if let r = item.reference, !r.isEmpty { more.append(l.t("Reference: {ref}", ["ref": r])) }
                if item.travelDate != nil || item.returnDate != nil {
                    more.append(l.t("Travel: {date}", ["date": date(item.travelDate)]) + (item.returnDate.map { " – \(date($0))" } ?? ""))
                }
                let what = l.t(Service.label(item.service)) + (item.description.map { $0.isEmpty ? "" : " — \($0)" } ?? "")
                return PrintedDocument.Row(cells: [what, money(item.price, currency)], details: more)
            }
        }
        for r in d.refunds {
            rows.append(.init(cells: [l.t("Refund {date}", ["date": date(r.date)]) + (r.note.map { $0.isEmpty ? "" : " — \($0)" } ?? ""), "−" + money(r.customerAmount, r.customerCurrency ?? b.priceCurrency)]))
        }
        let (name, lines) = agency(company)
        let contact = [d.customer.phone, d.customer.email].compactMap { $0?.isEmpty == false ? ltr($0!) : nil }.joined(separator: " · ")
        return PrintedDocument(
            fileName: l.t("Invoice {ref}", ["ref": ref]),
            language: lang,
            agencyName: name,
            agencyLines: lines,
            title: b.isActive ? l.t("INVOICE") : l.t("INVOICE — CANCELLED"),
            meta: [l.t("No. {ref}", ["ref": ref]), l.t("Date {date}", ["date": date(b.date)])],
            party: .init(kicker: l.t("Bill to"), name: d.customer.name, contact: contact.isEmpty ? nil : contact),
            blocks: [.table(.init(heading: nil,
                                  columns: [.init(title: l.t("Description"), numeric: false, weight: 3), .init(title: l.t("Amount"), numeric: true, weight: 1)],
                                  rows: rows, footer: nil))],
            total: .init(label: l.t("Total"), value: d.prices.map { money($0.net, $0.currency) }.joined(separator: " · ")),
            note: company.invoiceNote?.isEmpty == false ? company.invoiceNote : nil,
            signatures: [],
            credit: l.t("Made with folioiraq.com"),
            accent: accent(company),
            folded: company.docFold ?? true
        )
    }

    // MARK: Receipt or voucher

    public static func voucher(_ v: VoucherRow, company: Company, _ l: Localizer) -> PrintedDocument {
        let lang = l.language
        let date = DateFormat.day(v.date, language: lang)
        let ref = v.ref
        let titles = ["receipt": "RECEIPT", "payment": "PAYMENT VOUCHER", "expense": "EXPENSE VOUCHER", "transfer": "TRANSFER VOUCHER"]
        let title = l.t(titles[v.type] ?? "RECEIPT")
        var fields: [PrintedDocument.Field] = []
        if let party = v.partyName { fields.append(.init(label: l.t(v.type == "receipt" ? "Received from" : "Paid to"), value: party)) }
        if v.type == "expense" { fields.append(.init(label: l.t("For"), value: Labels.accountName(v.counterAccountName ?? "", l))) }
        if let ac = v.appliedCurrency, ac != v.currency, let aa = v.appliedAmount {
            fields.append(.init(label: l.t("Pays off"), value: l.t("{amount} of the {currency} balance", ["amount": MoneyFormat.string(aa, ac, language: lang), "currency": ac.rawValue])))
        }
        if v.type == "transfer" {
            var to = Labels.accountName(v.counterAccountName ?? "", l)
            if let cc = v.counterCurrency, cc != v.currency, let ca = v.counterAmount { to += " · " + MoneyFormat.string(ca, cc, language: lang) }
            fields.append(.init(label: l.t("To"), value: to))
        }
        if v.type != "receipt" { fields.append(.init(label: l.t("From"), value: Labels.accountName(v.moneyAccountName, l))) }
        if let n = v.bookingNumber { fields.append(.init(label: l.t("Booking"), value: "B-\(n)")) }
        if let r = v.reference, !r.isEmpty { fields.append(.init(label: l.t("Reference"), value: r)) }
        if let m = v.memo, !m.isEmpty { fields.append(.init(label: l.t("Note"), value: Labels.memo(m, l))) }
        let (name, lines) = agency(company)
        return PrintedDocument(
            fileName: ref,
            language: lang,
            agencyName: name,
            agencyLines: lines,
            title: v.isVoid ? l.t("{title} — CANCELLED", ["title": title]) : title,
            meta: [l.t("No. {ref}", ["ref": ref]), l.t("Date {date}", ["date": date])],
            party: nil,
            blocks: [.fields(fields)],
            total: .init(label: l.t("Amount"), value: MoneyFormat.string(v.amount, v.currency, language: lang)),
            note: nil,
            signatures: v.type == "receipt" ? [l.t("Received by")] : [l.t("Paid by"), l.t("Received by")],
            credit: l.t("Made with folioiraq.com"),
            accent: accent(company),
            folded: company.docFold ?? true
        )
    }

    // MARK: Statement

    public static func statement(_ s: Statement, company: Company, _ l: Localizer) -> PrintedDocument {
        let lang = l.language
        let customer = s.party.kind == "customer"
        var blocks: [PrintedDocument.Block] = []
        for sec in s.sections {
            let money = { (v: Int) in MoneyFormat.string(v, sec.currency, language: lang) }
            var rows = [PrintedDocument.Row(cells: [DateFormat.day(s.from, short: true, language: lang), "", l.t("Balance at the start"), "", "", money(sec.opening)], subtle: true)]
            for line in sec.lines {
                rows.append(.init(cells: [
                    DateFormat.day(line.date, short: true, language: lang), line.ref, Labels.memo(line.description, l),
                    line.increase != 0 ? money(line.increase) : "", line.decrease != 0 ? money(line.decrease) : "", money(line.balance),
                ]))
            }
            blocks.append(.table(.init(
                heading: sec.currency.rawValue,
                columns: [
                    .init(title: l.t("Date"), numeric: false, weight: 1.1),
                    .init(title: l.t("Ref"), numeric: false, weight: 0.9),
                    .init(title: l.t("Description"), numeric: false, weight: 2.6),
                    .init(title: l.t("Charges"), numeric: true, weight: 1.3),
                    .init(title: l.t("Payments"), numeric: true, weight: 1.3),
                    .init(title: "\(l.t("Balance")) (\(sec.currency))", numeric: true, weight: 1.4),
                ],
                rows: rows,
                footer: .init(cells: [l.t("Balance at the end"), "", "", money(sec.increase), money(sec.decrease), money(sec.closing)])
            )))
        }
        if s.sections.isEmpty { blocks.append(.text(l.t("No transactions in this period."))) }
        let (name, lines) = agency(company)
        let closing = s.sections.map { MoneyFormat.string($0.closing, $0.currency, language: lang) }.joined(separator: " · ")
        return PrintedDocument(
            fileName: l.t("Statement · {name}", ["name": s.party.name]),
            language: lang,
            agencyName: name,
            agencyLines: lines,
            title: l.t("STATEMENT"),
            meta: ["\(DateFormat.day(s.from, language: lang)) – \(DateFormat.day(s.to, language: lang))"],
            party: .init(kicker: l.t(customer ? "Customer" : "Supplier"), name: s.party.name, contact: s.party.phone.map(ltr)),
            blocks: blocks,
            total: s.sections.isEmpty ? nil : .init(
                label: l.t(customer ? "Balance due from {name}:" : "Balance due to {name}:", ["name": s.party.name]),
                value: closing),
            note: nil,
            signatures: [],
            credit: l.t("Made with folioiraq.com"),
            accent: accent(company),
            folded: company.docFold ?? true
        )
    }
}
