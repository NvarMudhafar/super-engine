import Foundation
import Testing
@testable import FolioKit

// The expected numbers in ExchangeTests come from the website's own
// functions (web/lib/format.ts) run on the same inputs, so the app and the
// website agree to the dinar.

let todayRates: Rates = ["USD": 1, "IQD": 1460, "EUR": 0.86, "TRY": 42]

func decode<T: Decodable>(_ json: String, as: T.Type = T.self) throws -> T {
    try JSONDecoder().decode(T.self, from: Data(json.utf8))
}

let companyJSON = """
{"id":1,"name":"Zagros Travel","baseCurrency":"USD","currencies":["USD","IQD"],"phone":"0750 123 4567","email":"info@zagros.iq",
 "address":"Gulan Street","city":"Erbil","invoiceNote":"Thank you!","plan":"basic"}
"""

func bookingJSON(supplier: Bool = true, cost: Bool = true, refunds: String = "[]", vouchers: String = "[]", items: String? = nil) -> String {
    """
    {"booking":{"id":7,"number":12,"date":"2026-12-01","service":"flight","status":"active","voidReason":null,
      "description":"EBL → IST","passengers":"Aram Ali\\nShno Aziz","reference":"X7K2PQ","travelDate":"2026-12-20","returnDate":"2026-12-27",
      "price":45000,"priceCurrency":"USD","refundedPrice":0,"costCurrency":"USD","notes":null,"rates":{"IQD":1450},
      "customerId":3,"supplierId":\(supplier ? "4" : "null"),"agentId":1,"createdAt":"2026-12-01T09:00:00Z"
      \(cost ? #","cost":40000,"refundedCost":0,"profitBase":5000"# : "")},
     "customer":{"id":3,"name":"Hawre","phone":"0750 111 2222","email":null},
     "supplier":\(supplier ? #"{"id":4,"name":"Qandil Travel"}"# : "null"),
     "agent":{"id":1,"name":"Owner"},"refunds":\(refunds),"vouchers":\(vouchers),"entries":[]\(items.map { #","items":\#($0)"# } ?? "")}
    """
}

@Suite struct ExchangeTests {
    @Test func pairsAreQuotedTheWayPeopleSayThem() {
        let p = Exchange.pair(.IQD, .USD, rates: todayRates)
        #expect(p == Exchange.Pair(major: .USD, minor: .IQD, rate: 1460))
        #expect(Exchange.convert(14_600_000, from: .IQD, to: .USD, major: p.major, rate: p.rate) == 10_000)
        #expect(Exchange.convert(10_000, from: .USD, to: .IQD, major: p.major, rate: p.rate) == 14_600_000)
        #expect(Exchange.convert(123_456_700, from: .IQD, to: .USD, major: p.major, rate: p.rate) == 84_559)
        let e = Exchange.pair(Currency("EUR"), Currency("TRY"), rates: todayRates)
        #expect(e.major == Currency("EUR"))
        #expect(abs(e.rate - 48.83720930232558) < 1e-9)
        #expect(Exchange.convert(5_000, from: Currency("EUR"), to: Currency("TRY"), major: e.major, rate: e.rate) == 244_186)
    }

    @Test func valuesInTheBaseCurrency() {
        #expect(Exchange.toBase(150_000_000, .IQD, base: .USD, rates: todayRates) == 102_740)
        #expect(Exchange.toBase(9_999, Currency("EUR"), base: .IQD, rates: todayRates) == 16_975_047)
        #expect(Exchange.toBase(100, Currency("GBP"), base: .USD, rates: todayRates) == nil, "no rate, no guess")
    }

    @Test func ratesAndRounding() {
        #expect(Exchange.rateText(1460) == "1,460")
        #expect(Exchange.rateText(36.5) == "36.5")
        #expect(Exchange.rateText(48.837209302) == "48.8372")
        #expect(Exchange.rateText(0.857142857) == "0.857143")
        #expect(Exchange.rateText(1622.2222) == "1,622")
        #expect(Exchange.roundTo(150_050, .IQD) == 150_100)
        #expect(Exchange.roundTo(-150_050, .IQD) == -150_000)
        #expect(Exchange.usdRate(.IQD, 1460, language: .ckb) == "1 دۆلار = 1,460 دینار")
        #expect(Exchange.parseRate("1,460") == 1460)
        #expect(Exchange.parseRate("0") == nil)
    }
}

@Suite struct BookingDraftTests {
    let company: Company
    init() throws { company = try decode(companyJSON) }

    @Test func aNewBookingStartsTodayInDollarsSoldByYou() {
        let d = BookingDraft.new(today: "2026-12-05", company: company, userId: 9)
        #expect(d.date == "2026-12-05")
        #expect(d.service == "flight")
        #expect(d.priceCurrency == .USD && d.costCurrency == .USD)
        #expect(d.agentId == 9)
        #expect(d.problem == "Choose the customer.")
    }

    @Test func profitAsYouType() {
        var d = BookingDraft.new(today: "2026-12-05", company: company, userId: 1)
        d.customer = PartyRef(id: 3, name: "Hawre")
        #expect(d.problem == "Enter what the customer pays you.")
        d.priceText = "450"
        d.costText = "400"
        #expect(d.problem == nil)
        #expect(d.profit(base: .USD, today: todayRates, enabled: company.currencies) == .init(value: 5_000, currency: .USD, approximate: false))
        // Sold in dollars, bought in dinars: worked out at the sale's rate.
        d.costCurrency = .IQD
        d.costText = "584,000"
        #expect(d.profit(base: .USD, today: todayRates, enabled: company.currencies) == .init(value: 5_000, currency: .USD, approximate: true))
        d.agreedRates = ["IQD": 1600]
        #expect(d.usesAgreedRate(today: todayRates, enabled: company.currencies))
        #expect(d.profit(base: .USD, today: todayRates, enabled: company.currencies)?.value == 8_500)
    }

    @Test func theSaleAlwaysRecordsItsRates() throws {
        var d = BookingDraft.new(today: "2026-12-05", company: company, userId: 1, service: "visa")
        d.customer = PartyRef(id: 3, name: "Hawre")
        d.priceText = "120"
        d.returnDate = "2026-12-30" // a visa has no return date: not sent
        #expect(d.rateCurrencies(enabled: company.currencies) == [.IQD], "dinars, since a dollar sale is so often paid in dinars")
        let input = try #require(d.input(today: todayRates, enabled: company.currencies))
        #expect(input.rates == ["IQD": 1460])
        #expect(input.returnDate == nil)
        #expect(input.price == 12_000 && input.cost == 0)
        let json = String(decoding: try JSONEncoder().encode(input), as: UTF8.self)
        #expect(json.contains(#""supplierId":null"#), "an edit can clear the supplier")
    }

    @Test func aBookingOfSeveralItemsSendsEachOne() throws {
        var d = BookingDraft.new(today: "2026-12-05", company: company, userId: 1)
        d.customer = PartyRef(id: 3, name: "Hawre")
        d.supplier = PartyRef(id: 4, name: "Qandil Travel")
        d.description = "EBL → IST"
        d.passengers = "Aram Ali"
        d.priceText = "300"
        d.costText = "270"
        d.addItem()
        #expect(d.extraItems.first?.service == "hotel", "a hotel usually follows a ticket")
        #expect(d.extraItems.first?.passengers == "", "each item says who it is for")
        #expect(d.problem == "Enter what the customer pays you.", "every item needs a price")
        d.extraItems[0].description = "Hilton Istanbul"
        d.extraItems[0].passengers = "Aram Ali\nShno Aziz"
        d.extraItems[0].priceText = "700"
        d.extraItems[0].costText = "600"
        d.extraItems[0].supplier = PartyRef(id: 5, name: "Hilton")
        #expect(d.problem == nil)
        #expect(d.price == 100_000 && d.cost == 87_000)
        #expect(d.profit(base: .USD, today: todayRates, enabled: company.currencies)?.value == 13_000)
        let input = try #require(d.input(today: todayRates, enabled: company.currencies))
        #expect(input.items?.map(\.service) == ["flight", "hotel"])
        #expect(input.items?.map(\.price) == [30_000, 70_000])
        #expect(input.items?.map(\.supplierId) == [4, 5])
        #expect(input.price == 100_000, "the whole booking, for older servers")
        #expect(input.passengers == "Aram Ali\nShno Aziz", "everyone on it, each once")
        let json = String(decoding: try JSONEncoder().encode(input), as: UTF8.self)
        #expect(json.contains(#""items":[{"#))
        // One item: a list of one, so its quantity and currencies are said too.
        d.extraItems = []
        #expect(try #require(d.input(today: todayRates, enabled: company.currencies)).items?.count == 1)
    }

    @Test func itemsInDollarsAndDinarsWithAQuantity() throws {
        var d = BookingDraft.new(today: "2026-12-05", company: company, userId: 1)
        d.customer = PartyRef(id: 3, name: "Hawre")
        d.quantity = 3
        d.priceText = "300"
        d.costText = "270"
        d.addItem()
        #expect(d.extraItems[0].priceCurrency == .USD, "starts as the last item's")
        d.extraItems[0].service = "visa"
        d.extraItems[0].quantity = 2
        d.extraItems[0].priceCurrency = .IQD
        d.extraItems[0].priceText = "146,000"
        d.extraItems[0].costText = "60"
        #expect(d.prices == [CurrencyTotal(currency: .USD, amount: 90_000), CurrencyTotal(currency: .IQD, amount: 29_200_000)])
        #expect(d.costs == [CurrencyTotal(currency: .USD, amount: 93_000)])
        // $900 + $200 of dinars − $930, at 1,460.
        #expect(d.profit(base: .USD, today: todayRates, enabled: company.currencies) == .init(value: 17_000, currency: .USD, approximate: true))
        let input = try #require(d.input(today: todayRates, enabled: company.currencies))
        #expect(input.items?.map(\.quantity) == [3, 2])
        #expect(input.items?.map(\.price) == [90_000, 29_200_000], "for all of them together")
        #expect(input.items?.map(\.priceCurrency) == [.USD, .IQD])
        #expect(input.price == 90_000 && input.priceCurrency == .USD, "never dollars and dinars added up")
    }

    @Test func aBookingOwedInTwoCurrenciesIsSettledInEach() throws {
        let items = #"""
        [{"id":1,"service":"flight","description":"EBL → IST","passengers":null,"reference":null,"travelDate":null,"returnDate":null,"supplierId":null,"supplierName":null,"quantity":3,"price":90000,"priceCurrency":"USD","costCurrency":"USD","refundedPrice":0,
          "segments":[{"airline":"TK","flight":"789","cls":null,"date":"2026-12-20","from":"EBL","to":"IST","depart":null,"arrive":null,"nextDay":false}]},
         {"id":2,"service":"visa","description":"Turkey","passengers":null,"reference":null,"travelDate":null,"returnDate":null,"supplierId":null,"supplierName":null,"quantity":2,"price":30000000,"priceCurrency":"IQD","costCurrency":"USD","refundedPrice":0}]
        """#
        let paid = #"[{"id":1,"type":"receipt","number":1,"date":"2026-12-02","amount":90000,"currency":"USD","accountName":"Cash","partyId":3,"appliedCurrency":"USD","appliedAmount":90000,"status":"active"}]"#
        let json = bookingJSON(vouchers: paid, items: items).replacingOccurrences(of: #""price":45000,"priceCurrency":"USD","refundedPrice":0"#,
            with: #""price":90000,"priceCurrency":"USD","refundedPrice":0,"prices":[{"currency":"USD","amount":90000,"refunded":0},{"currency":"IQD","amount":30000000,"refunded":0}]"#)
        let detail = try decode(json, as: BookingDetail.self)
        #expect(detail.owing == [BookingDetail.Due(currency: .IQD, net: 30_000_000, received: 0)], "the dollars are paid, the dinars are not")

        let doc = Documents.invoice(detail, company: company, .load(.en))
        guard case let .table(table) = doc.blocks.first else { Issue.record("no table"); return }
        #expect(table.rows[0].cells[1] == "$900.00" && table.rows[0].details.contains("3 × $300.00"))
        #expect(table.rows[1].cells[1].contains("300,000"))
        #expect(doc.total?.value.contains("$900.00 · ") == true)

        // Editing starts from the price of one, in each item's currency, with its flights.
        var d = BookingDraft.editing(detail)
        #expect(d.quantity == 3 && d.priceText == "300.00" && d.segments?.count == 1)
        #expect(d.extraItems[0].quantity == 2 && d.extraItems[0].priceCurrency == .IQD)
        d.customer = PartyRef(id: 3, name: "Hawre")
        #expect(d.input(today: todayRates, enabled: company.currencies)?.items?.map(\.price) == [90_000, 30_000_000])
    }

    @Test func editingABookingOfSeveralItemsLoadsThemAll() throws {
        let items = #"""
        [{"id":1,"service":"flight","description":"EBL → IST","passengers":"Aram Ali","reference":"X7K2PQ","travelDate":"2026-12-20","returnDate":null,"supplierId":4,"supplierName":"Qandil Travel","price":30000,"refundedPrice":0,"cost":27000,"refundedCost":0,"profitBase":3000},
         {"id":2,"service":"hotel","description":"Hilton Istanbul","passengers":"Shno Aziz","reference":"H-9","travelDate":"2026-12-20","returnDate":"2026-12-27","supplierId":5,"supplierName":"Hilton","price":15000,"refundedPrice":0,"cost":13000,"refundedCost":0,"profitBase":2000}]
        """#
        let d = BookingDraft.editing(try decode(bookingJSON(items: items), as: BookingDetail.self))
        #expect(d.service == "flight" && d.description == "EBL → IST" && d.passengers == "Aram Ali")
        #expect(d.supplier?.id == 4 && d.priceText == "300.00")
        #expect(d.extraItems.count == 1)
        #expect(d.extraItems[0].service == "hotel" && d.extraItems[0].supplier?.name == "Hilton" && d.extraItems[0].costText == "130.00")
        #expect(d.price == 45_000)
    }

    @Test func editingStartsFromTheSavedBooking() throws {
        let detail = try decode(bookingJSON(), as: BookingDetail.self)
        let d = BookingDraft.editing(detail)
        #expect(d.customer == PartyRef(id: 3, name: "Hawre"))
        #expect(d.supplier == PartyRef(id: 4, name: "Qandil Travel"))
        #expect(d.priceText == "450.00" && d.costText == "400.00")
        #expect(d.agreedRates == ["IQD": 1450])
        #expect(d.hints.travel == "Departure" && d.hints.ret == "Return")
    }
}

@Suite struct PaymentDraftTests {
    @Test func dinarsPayingOffADollarBooking() throws {
        var p = PaymentDraft(kind: .customerPaid, accountCurrency: .IQD, appliedCurrency: .USD, today: todayRates)
        #expect(p.isCrossCurrency)
        #expect(p.rateText == "1,460")
        p.setAmount("146,000")
        #expect(p.applied == 10_000)
        // The customer pays 146,000 dinars for $90 of the balance: the rate follows.
        p.setApplied("90")
        #expect(p.rateText == "1,622")
        p.setRate("1500")
        #expect(p.appliedText == "97.33")
        let input = try #require(p.input(date: "2026-12-05", moneyAccountId: 2, partyId: 3, bookingId: 7))
        #expect(input.type == "receipt")
        #expect(input.amount == 14_600_000)
        #expect(input.appliedCurrency == .USD && input.appliedAmount == 9_733)
        #expect(input.bookingId == 7)
    }

    @Test func aBookingsAgreedRateComesFirst() {
        let p = PaymentDraft(kind: .customerPaid, accountCurrency: .IQD, appliedCurrency: .USD, today: todayRates, agreed: ["IQD": 1450])
        #expect(p.rateText == "1,450")
    }

    @Test func sameCurrencySendsNoConversion() throws {
        var p = PaymentDraft(kind: .paySupplier, accountCurrency: .USD, appliedCurrency: .USD, today: todayRates)
        p.setAmount("400")
        let input = try #require(p.input(date: "2026-12-05", moneyAccountId: 1, partyId: 4, reference: "FIB 8812"))
        #expect(input.type == "payment" && input.amount == 40_000)
        #expect(input.appliedAmount == nil && input.appliedCurrency == .USD)
        #expect(input.reference == "FIB 8812" && input.memo == nil)
        let json = String(decoding: try JSONEncoder().encode(input), as: UTF8.self)
        #expect(!json.contains("appliedAmount") && !json.contains("bookingId"))
        p.setAmount("")
        #expect(p.input(date: "2026-12-05", moneyAccountId: 1, partyId: 4) == nil)
    }

    @Test func expenses() throws {
        let e = VoucherInput.expense(date: "2026-12-05", moneyAccountId: 1, amount: 50_000, expenseAccountId: 30, memo: "December rent")
        let json = String(decoding: try JSONEncoder().encode(e), as: UTF8.self)
        #expect(json.contains(#""type":"expense""#) && json.contains(#""expenseAccountId":30"#) && !json.contains("partyId"))
    }
}

@Suite struct RefundDraftTests {
    @Test func whatTheAgencyKeeps() throws {
        let detail = try decode(bookingJSON(vouchers: #"[{"id":1,"type":"receipt","number":1,"date":"2026-12-02","amount":45000,"currency":"USD","accountName":"Cash box – USD","partyId":3,"appliedCurrency":"USD","appliedAmount":45000,"status":"active"}]"#), as: BookingDetail.self)
        #expect(detail.received == 45_000 && detail.left == 0)
        var r = RefundDraft(booking: detail, today: "2026-12-05", todayRates: todayRates, handsCash: true)
        #expect(r.payBack, "they paid, so there is money to hand back")
        #expect(r.problem == "Enter an amount.")
        r.supplierText = "360"
        r.customerText = "350"
        #expect(r.kept(base: .USD)! == (1_000, .USD))
        #expect(r.profitAfter(base: .USD)! == (6_000, .USD))
        r.payFrom = 5
        #expect(r.input(handsCash: true) == RefundInput(date: "2026-12-05", customerAmount: 35_000, supplierAmount: 36_000, payBackFrom: 5))
        #expect(r.input(handsCash: false).payBackFrom == nil, "an agent records it; the accountant hands it back")
    }

    @Test func agentsDontSeeTheCost() throws {
        let detail = try decode(bookingJSON(cost: false), as: BookingDetail.self)
        let r = RefundDraft(booking: detail, today: "2026-12-05", todayRates: todayRates, handsCash: false)
        #expect(r.leftCost == nil && r.profitAfter(base: .USD) == nil)
        #expect(!r.payBack)
    }

    @Test func aHandedBackRefundCountsAgainstWhatWasPaid() throws {
        let vouchers = #"""
        [{"id":1,"type":"receipt","number":1,"date":"2026-12-02","amount":45000,"currency":"USD","accountName":"Cash","partyId":3,"appliedCurrency":"USD","appliedAmount":45000,"status":"active"},
         {"id":2,"type":"payment","number":1,"date":"2026-12-03","amount":10000,"currency":"USD","accountName":"Cash","partyId":3,"appliedCurrency":"USD","appliedAmount":10000,"status":"active"},
         {"id":3,"type":"receipt","number":2,"date":"2026-12-04","amount":500,"currency":"USD","accountName":"Cash","partyId":3,"appliedCurrency":"USD","appliedAmount":500,"status":"void"}]
        """#
        let detail = try decode(bookingJSON(vouchers: vouchers), as: BookingDetail.self)
        #expect(detail.received == 35_000)
    }
}

@Suite struct ReportPeriodTests {
    @Test func periods() {
        #expect(ReportPeriod.thisMonth.range(today: "2026-12-05") == ("2026-12-01", "2026-12-05"))
        #expect(ReportPeriod.lastMonth.range(today: "2026-01-15") == ("2025-12-01", "2025-12-31"))
        #expect(ReportPeriod.lastMonth.range(today: "2028-03-02") == ("2028-02-01", "2028-02-29"))
        #expect(ReportPeriod.thisYear.range(today: "2026-12-05") == ("2026-01-01", "2026-12-05"))
        #expect(ReportPeriod.lastYear.range(today: "2026-12-05") == ("2025-01-01", "2025-12-31"))
    }
}

@Suite struct LabelsTests {
    let ckb = Localizer.load(.ckb)
    let en = Localizer.load(.en)

    @Test func builtInNamesAreTranslatedTypedOnesAreNot() {
        #expect(Labels.accountName("Cash box – USD", en) == "Cash box – USD")
        #expect(Labels.accountName("Cash box – USD", ckb) == ckb.t("Cash box – {currency}", ["currency": "USD"]))
        #expect(Labels.accountName("Rent", ckb) == ckb.t("Rent"))
        #expect(Labels.accountName("Hawre’s own box", ckb) == "Hawre’s own box")
    }

    @Test func entryDescriptions() {
        let m = Labels.memo("Flight · Received from Hawre", ckb)
        #expect(m.hasPrefix(ckb.t("Flight")))
        #expect(m.contains(ckb.t("Received from {name}", ["name": "Hawre"])))
        #expect(Labels.memo("Flight · Received from Hawre", en) == "Flight · Received from Hawre")
    }
}

@Suite struct DocumentTests {
    let company: Company
    init() throws { company = try decode(companyJSON) }

    @Test func theAgencysColourAndFold() throws {
        let navy: Company = try decode(companyJSON.replacingOccurrences(of: #""plan":"basic""#, with: ##""plan":"basic","docAccent":"#1C3A78","docFold":false"##))
        #expect(Documents.accent(navy) == 0x1C3A78)
        let detail = try decode(bookingJSON(), as: BookingDetail.self)
        let doc = Documents.invoice(detail, company: navy, .load(.en))
        #expect(doc.accent == 0x1C3A78)
        #expect(!doc.folded)
        let odd: Company = try decode(companyJSON.replacingOccurrences(of: #""plan":"basic""#, with: #""plan":"basic","docAccent":"navy""#))
        #expect(Documents.accent(odd) == Documents.apricot)
    }

    @Test func aBookingOfSeveralItemsHasALineForEach() throws {
        let items = #"""
        [{"id":1,"service":"flight","description":"EBL → IST","passengers":"Aram Ali","reference":"X7K2PQ","travelDate":"2026-12-20","returnDate":null,"supplierId":4,"supplierName":"Qandil Travel","price":30000,"refundedPrice":0,"cost":27000,"refundedCost":0,"profitBase":3000},
         {"id":2,"service":"hotel","description":"Hilton Istanbul","passengers":"Aram Ali\nShno Aziz","reference":"H-9","travelDate":"2026-12-20","returnDate":"2026-12-27","supplierId":5,"supplierName":"Hilton","price":15000,"refundedPrice":0,"cost":13000,"refundedCost":0,"profitBase":2000}]
        """#
        let detail = try decode(bookingJSON(items: items), as: BookingDetail.self)
        #expect(detail.hasSeveralItems)
        #expect(detail.items?.map(\.service) == ["flight", "hotel"])
        let doc = Documents.invoice(detail, company: company, .load(.en))
        guard case let .table(table) = doc.blocks.first else { Issue.record("no table"); return }
        #expect(table.rows[0].cells == ["Flight — EBL → IST", "$300.00"])
        #expect(table.rows[0].details.contains("Passengers: Aram Ali"), "the ticket is for Aram only")
        #expect(table.rows[1].cells == ["Hotel — Hilton Istanbul", "$150.00"])
        #expect(table.rows[1].details.contains("Passengers: Aram Ali, Shno Aziz"))
        #expect(table.rows[1].details.contains("Travel: 20 Dec 2026 – 27 Dec 2026"))
        // One item, or an older server with none: the booking is the one line, as before.
        #expect(try !decode(bookingJSON(), as: BookingDetail.self).hasSeveralItems)
        let agentView = items.replacingOccurrences(of: #","cost":27000,"refundedCost":0,"profitBase":3000"#, with: "")
            .replacingOccurrences(of: #","cost":13000,"refundedCost":0,"profitBase":2000"#, with: "")
        let forAgent = try decode(bookingJSON(cost: false, items: agentView), as: BookingDetail.self)
        #expect(forAgent.items?.allSatisfy { $0.cost == nil && $0.profitBase == nil } == true)
    }

    @Test func anInvoiceReadsLikeTheWebsitesPrintout() throws {
        let refunds = #"[{"id":1,"date":"2026-12-03","customerAmount":5000,"supplierAmount":4000,"note":"date change"}]"#
        let detail = try decode(bookingJSON(refunds: refunds).replacingOccurrences(of: #""refundedPrice":0"#, with: #""refundedPrice":5000"#), as: BookingDetail.self)
        let doc = Documents.invoice(detail, company: company, .load(.en))
        #expect(doc.fileName == "Invoice B-12")
        #expect(doc.title == "INVOICE")
        #expect(doc.meta == ["No. B-12", "Date 1 Dec 2026"])
        #expect(doc.agencyName == "Zagros Travel")
        #expect(doc.agencyLines.first == "\u{2068}Gulan Street, Erbil\u{2069}") // isolated, for Kurdish pages
        #expect(doc.party?.name == "Hawre")
        guard case let .table(table) = doc.blocks.first else { Issue.record("no table"); return }
        #expect(table.rows[0].cells == ["Flight — EBL → IST", "$450.00"])
        #expect(table.rows[0].details.contains("Passengers: Aram Ali, Shno Aziz"))
        #expect(table.rows[0].details.contains("Travel: 20 Dec 2026 – 27 Dec 2026"))
        #expect(table.rows[1].cells == ["Refund 3 Dec 2026 — date change", "−$50.00"])
        #expect(doc.total?.value == "$400.00")
        #expect(doc.note == "Thank you!")
        #expect(doc.credit == "Made with folioiraq.com")
        #expect(doc.signatures.isEmpty, "invoices carry no signature lines")
        #expect(doc.accent == Documents.apricot && doc.folded, "Folio's look unless the agency changes it")
        let ku = Documents.invoice(detail, company: company, .load(.ckb))
        #expect(ku.title == Localizer.load(.ckb).t("INVOICE"))
        #expect(ku.title != "INVOICE")
    }

    @Test func aReceipt() throws {
        let v = try decode(#"""
        {"id":5,"type":"receipt","number":31,"date":"2026-12-05","status":"active","moneyAccountName":"Cash box – IQD","currency":"IQD",
         "amount":14600000,"partyName":"Hawre","partyKind":"customer","appliedCurrency":"USD","appliedAmount":10000,
         "counterAccountName":null,"counterCurrency":null,"counterAmount":null,"bookingId":7,"bookingNumber":12,
         "reference":null,"memo":null,"createdBy":"Dana"}
        """#, as: VoucherRow.self)
        let doc = Documents.voucher(v, company: company, .load(.en))
        #expect(doc.fileName == "R-31")
        #expect(doc.title == "RECEIPT")
        #expect(doc.total?.value == "146,000 IQD")
        guard case let .fields(fields) = doc.blocks.first else { Issue.record("no fields"); return }
        #expect(fields.map(\.label) == ["Received from", "Pays off", "Booking"])
        #expect(fields[1].value == "$100.00 of the USD balance")
        #expect(doc.signatures == ["Received by"])
    }

    @Test func aStatement() throws {
        let s = try decode(#"""
        {"party":{"id":3,"name":"Hawre","kind":"customer","phone":"0750 111 2222","email":null},"from":"2026-10-01","to":"2026-12-05",
         "sections":[{"currency":"USD","opening":2000,"closing":47000,"increase":45000,"decrease":0,
           "lines":[{"date":"2026-12-01","ref":"B-12","link":"/bookings/7","kind":"booking","description":"Flight · EBL → IST","increase":45000,"decrease":0,"balance":47000}]}]}
        """#, as: Statement.self)
        let doc = Documents.statement(s, company: company, .load(.en))
        #expect(doc.title == "STATEMENT")
        #expect(doc.party?.kicker == "Customer")
        guard case let .table(t) = doc.blocks.first else { Issue.record("no table"); return }
        #expect(t.rows.count == 2)
        #expect(t.rows[0].cells[2] == "Balance at the start" && t.rows[0].subtle)
        #expect(t.footer?.cells.last == "$470.00")
        #expect(doc.total?.label == "Balance due from Hawre:")
    }
}
