import Foundation

// What a form holds while someone fills it in, and the rules that turn it
// into what the server saves. They follow the website's forms
// (web/pages/BookingForm.tsx, web/components/forms.tsx) and live here, away
// from the screens, so they are tested on any machine.

/// A customer or supplier picked in a form.
public struct PartyRef: Equatable, Hashable, Sendable {
    public let id: Int
    public let name: String

    public init(id: Int, name: String) {
        self.id = id
        self.name = name
    }
}

/// What to call each field for each service: a hotel has "Check-in", not "Departure".
public struct ServiceHints: Sendable {
    public let description: String
    public let reference: String
    public let travel: String
    /// Nil when the service has no second date (a visa).
    public let ret: String?
    public let price: String?
    public let cost: String?

    public static func of(_ service: String) -> ServiceHints {
        all[service] ?? all["other"]!
    }

    static let all: [String: ServiceHints] = [
        "flight": .init(description: "EBL → IST → EBL, Turkish Airlines", reference: "PNR or ticket number", travel: "Departure", ret: "Return", price: nil, cost: nil),
        "change": .init(description: "Which ticket, and what changed: new date, route or name", reference: "New PNR or ticket number",
                        travel: "New departure", ret: "New return",
                        price: "Change fee, fare difference and your service fee.",
                        cost: "What the airline or ticketing agent charges you for the change."),
        "hotel": .init(description: "Hotel name, city, room, nights", reference: "Hotel confirmation number", travel: "Check-in", ret: "Check-out", price: nil, cost: nil),
        "visa": .init(description: "Country and visa type", reference: "Application or visa number", travel: "Travel date", ret: nil, price: nil, cost: nil),
        "umrah_hajj": .init(description: "Package name, hotel, departure group", reference: "Group or contract number", travel: "Departure", ret: "Return", price: nil, cost: nil),
        "package": .init(description: "Package name and destination", reference: "Voucher number", travel: "Start", ret: "End", price: nil, cost: nil),
        "transport": .init(description: "Route and vehicle", reference: "Voucher number", travel: "Date", ret: "Return", price: nil, cost: nil),
        "insurance": .init(description: "Cover and destination", reference: "Policy number", travel: "Cover starts", ret: "Cover ends", price: nil, cost: nil),
        "other": .init(description: "What was sold", reference: "Reference", travel: "Date", ret: nil, price: nil, cost: nil),
    ]
}

extension Service {
    /// In the order the website offers them.
    public static let keys = ["flight", "change", "hotel", "visa", "umrah_hajj", "package", "transport", "insurance", "other"]
}

/// An amount someone typed, in hundredths, rounded to the currency's own steps (whole dinars).
public func typedAmount(_ text: String, _ currency: Currency) -> Int? {
    MoneyFormat.parse(text).map { Exchange.roundTo(Double($0), currency) }
}

/// An amount as it starts out in a field: "450.00", "1,173,840" (commas are fine to type over).
public func amountFieldText(_ minor: Int, _ currency: Currency) -> String {
    MoneyFormat.digits(abs(minor), decimals: currency.decimals)
}

// MARK: - Booking

/// A second (third…) thing sold in a booking: its own service, travellers,
/// supplier and quantity, and what one costs in its own currencies.
public struct ItemDraft: Equatable, Sendable, Identifiable {
    public let id = UUID()
    public var service: String
    public var supplier: PartyRef?
    public var description = ""
    public var passengers = ""
    public var reference = ""
    public var travelDate: String?
    public var returnDate: String?
    /// How many of the same: three tickets on one flight, two visas.
    public var quantity = 1
    /// For one of them.
    public var priceText = ""
    public var priceCurrency: Currency
    public var costText = ""
    public var costCurrency: Currency
    public var segments: [Segment]? = nil
    public var tickets: [Ticket]? = nil

    public init(service: String, priceCurrency: Currency, costCurrency: Currency) {
        self.service = service
        self.priceCurrency = priceCurrency
        self.costCurrency = costCurrency
    }

    public var hints: ServiceHints { .of(service) }
    /// What the customer pays for all of them; nil until a price is typed.
    public var price: Int? { typedAmount(priceText, priceCurrency).map { $0 * quantity } }
    public var cost: Int { (typedAmount(costText, costCurrency) ?? 0) * quantity }
}

public struct BookingDraft: Equatable, Sendable {
    public var date: String
    public var service: String
    public var customer: PartyRef?
    public var supplier: PartyRef?
    public var description = ""
    public var passengers = ""
    public var reference = ""
    public var travelDate: String?
    public var returnDate: String?
    /// How many of the first item; its price and cost are for one of them.
    public var quantity = 1
    public var priceText = ""
    public var priceCurrency: Currency
    public var costText = ""
    public var costCurrency: Currency
    public var agentId: Int?
    public var notes = ""
    /// Rates agreed for this sale; a currency left out uses today's rate.
    public var agreedRates: Rates = [:]
    /// Nil keeps what the booking has.
    public var segments: [Segment]? = nil
    public var tickets: [Ticket]? = nil
    public var passports: [Passport]? = nil
    /// Everything sold after the first (whose fields are those above).
    public var extraItems: [ItemDraft] = []

    /// One more thing in the booking: the next one usually sold with a trip,
    /// its travellers left for whoever it is for.
    public mutating func addItem() {
        let last = extraItems.last?.service ?? service
        // Its currencies start as the last item's; each item can change its own.
        extraItems.append(ItemDraft(service: last == "flight" ? "hotel" : last == "hotel" ? "visa" : "flight",
                                    priceCurrency: extraItems.last?.priceCurrency ?? priceCurrency,
                                    costCurrency: extraItems.last?.costCurrency ?? costCurrency))
    }

    /// A new booking: today, a flight, in dollars when the agency uses them, sold by you.
    public static func new(today: String, company: Company, userId: Int, service: String = "flight", customer: PartyRef? = nil) -> BookingDraft {
        let cur: Currency = company.currencies.contains(.USD) ? .USD : company.baseCurrency
        return BookingDraft(date: today, service: service, customer: customer, priceCurrency: cur, costCurrency: cur, agentId: userId)
    }

    /// A saved booking, to change it.
    public static func editing(_ d: BookingDetail) -> BookingDraft {
        let b = d.booking
        var draft = BookingDraft(date: b.date, service: b.service, priceCurrency: b.priceCurrency, costCurrency: b.costCurrency, agentId: b.agentId)
        draft.customer = PartyRef(id: d.customer.id, name: d.customer.name)
        draft.supplier = d.supplier.map { PartyRef(id: $0.id, name: $0.name) }
        draft.description = b.description ?? ""
        draft.passengers = b.passengers ?? ""
        draft.reference = b.reference ?? ""
        draft.travelDate = b.travelDate
        draft.returnDate = b.returnDate
        draft.priceText = amountFieldText(b.price, b.priceCurrency)
        draft.costText = b.cost.map { amountFieldText($0, b.costCurrency) } ?? ""
        draft.notes = b.notes ?? ""
        draft.agreedRates = b.rates ?? [:]
        // The flights it has, so one more is added to them.
        draft.segments = b.segments?.isEmpty == false ? b.segments : nil
        if let items = d.items, let first = items.first {
            let flights = { (item: BookingDetail.Item) in item.segments?.isEmpty == false ? item.segments : nil }
            let ref = { (item: BookingDetail.Item) in item.supplierId.map { PartyRef(id: $0, name: item.supplierName ?? "") } }
            draft.service = first.service
            draft.supplier = ref(first)
            draft.description = first.description ?? ""
            draft.passengers = first.passengers ?? (d.hasSeveralItems ? "" : draft.passengers)
            draft.reference = first.reference ?? ""
            draft.travelDate = first.travelDate
            draft.returnDate = first.returnDate
            draft.quantity = first.count
            draft.priceCurrency = first.priceCurrency ?? b.priceCurrency
            draft.costCurrency = first.costCurrency ?? b.costCurrency
            draft.priceText = amountFieldText(first.price / first.count, draft.priceCurrency)
            draft.costText = first.cost.map { amountFieldText($0 / first.count, draft.costCurrency) } ?? ""
            draft.segments = flights(first) ?? (d.hasSeveralItems ? nil : draft.segments)
            draft.extraItems = items.dropFirst().map { item in
                var x = ItemDraft(service: item.service, priceCurrency: item.priceCurrency ?? b.priceCurrency, costCurrency: item.costCurrency ?? b.costCurrency)
                x.supplier = ref(item)
                x.description = item.description ?? ""
                x.passengers = item.passengers ?? ""
                x.reference = item.reference ?? ""
                x.travelDate = item.travelDate
                x.returnDate = item.returnDate
                x.quantity = item.count
                x.priceText = amountFieldText(item.price / item.count, x.priceCurrency)
                x.costText = item.cost.map { amountFieldText($0 / item.count, x.costCurrency) } ?? ""
                x.segments = flights(item)
                return x
            }
        }
        return draft
    }

    public var hints: ServiceHints { .of(service) }
    /// The first item's price and cost, for all of it.
    private var firstPrice: Int? { typedAmount(priceText, priceCurrency).map { $0 * quantity } }
    private var firstCost: Int { (typedAmount(costText, costCurrency) ?? 0) * quantity }

    /// Every item has a price.
    public var isPriced: Bool { firstPrice != nil && extraItems.allSatisfy { $0.price != nil } }
    /// What the customer pays, in each currency.
    public var prices: [CurrencyTotal] {
        CurrencyTotal.sum([(priceCurrency, firstPrice ?? 0)] + extraItems.map { ($0.priceCurrency, $0.price ?? 0) })
    }
    /// What it costs, in each currency.
    public var costs: [CurrencyTotal] {
        CurrencyTotal.sum([(costCurrency, firstCost)] + extraItems.map { ($0.costCurrency, $0.cost) })
    }
    /// What the customer pays in the first item's currency; nil until every item has a price.
    public var price: Int? { isPriced ? (prices.first { $0.currency == priceCurrency }?.amount ?? 0) : nil }
    public var cost: Int { costs.first { $0.currency == costCurrency }?.amount ?? 0 }

    /// The currencies this sale's rate line covers: its items' own, plus dinars
    /// (a dollar sale is so often paid in dinars later), never the dollar itself.
    public func rateCurrencies(enabled: [Currency]) -> [Currency] {
        var out: [Currency] = []
        let own = [priceCurrency, costCurrency] + extraItems.flatMap { [$0.priceCurrency, $0.costCurrency] }
        for c in own + (enabled.contains(.IQD) ? [.IQD] : []) where c != .USD && !out.contains(c) {
            out.append(c)
        }
        return out
    }

    /// The rates recorded with the sale: agreed where changed, today's otherwise.
    public func saleRates(today: Rates, enabled: [Currency]) -> Rates {
        var out: Rates = [:]
        for c in rateCurrencies(enabled: enabled) {
            if let r = agreedRates[c.rawValue] ?? today[c.rawValue], r > 0 { out[c.rawValue] = r }
        }
        return out
    }

    /// Whether the person changed a rate away from today's.
    public func usesAgreedRate(today: Rates, enabled: [Currency]) -> Bool {
        rateCurrencies(enabled: enabled).contains { c in
            if let r = agreedRates[c.rawValue] { return r != today[c.rawValue] }
            return false
        }
    }

    public struct Profit: Equatable, Sendable {
        public let value: Int
        public let currency: Currency
        /// The sale is in more than one currency: worked out with the rate.
        public let approximate: Bool
    }

    /// The profit as you type, the way the website shows it.
    public func profit(base: Currency, today: Rates, enabled: [Currency]) -> Profit? {
        let parts = (prices.map { ($0.currency, $0.amount) } + costs.map { ($0.currency, -$0.amount) }).filter { $0.1 != 0 }
        guard let first = parts.first else { return Profit(value: 0, currency: priceCurrency, approximate: false) }
        if parts.allSatisfy({ $0.0 == first.0 }) {
            return Profit(value: parts.reduce(0) { $0 + $1.1 }, currency: first.0, approximate: false)
        }
        let rates = today.merging(saleRates(today: today, enabled: enabled)) { _, sale in sale }
        var value = 0
        for (currency, amount) in parts {
            guard let b = Exchange.toBase(amount, currency, base: base, rates: rates) else { return nil }
            value += b
        }
        return Profit(value: value, currency: base, approximate: true)
    }

    /// What's missing, as text to translate; nil when the booking can be saved.
    public var problem: String? {
        if customer == nil { return "Choose the customer." }
        if !isPriced { return "Enter what the customer pays you." }
        return nil
    }

    public func input(today: Rates, enabled: [Currency]) -> BookingInput? {
        guard problem == nil, let customer, let price else { return nil }
        var input = BookingInput(
            date: date, service: service, customerId: customer.id, supplierId: supplier?.id,
            description: description, passengers: passengers, reference: reference,
            travelDate: travelDate, returnDate: hints.ret == nil ? nil : returnDate,
            price: price, priceCurrency: priceCurrency, cost: cost, costCurrency: costCurrency,
            agentId: agentId, notes: notes, rates: saleRates(today: today, enabled: enabled),
            segments: segments, tickets: tickets, passports: passports
        )
        // Each item as itself; the booking as a whole for older servers.
        let first = BookingInput.Item(
            service: service, description: description, passengers: passengers, reference: reference,
            travelDate: travelDate, returnDate: hints.ret == nil ? nil : returnDate, supplierId: supplier?.id,
            quantity: quantity, price: firstPrice ?? 0, priceCurrency: priceCurrency, cost: firstCost, costCurrency: costCurrency,
            segments: segments, tickets: tickets)
        let rest = extraItems.map { x in
            BookingInput.Item(
                service: x.service, description: x.description, passengers: x.passengers, reference: x.reference,
                travelDate: x.travelDate, returnDate: x.hints.ret == nil ? nil : x.returnDate, supplierId: x.supplier?.id,
                quantity: x.quantity, price: x.price ?? 0, priceCurrency: x.priceCurrency, cost: x.cost, costCurrency: x.costCurrency,
                segments: x.segments, tickets: x.tickets)
        }
        input.items = [first] + rest
        input.supplierId = input.items?.first { $0.supplierId != nil }?.supplierId
        var everyone: [String] = []
        for item in input.items ?? [] {
            for name in item.passengers.split(whereSeparator: \.isNewline).map({ $0.trimmingCharacters(in: .whitespaces) }) where !name.isEmpty && !everyone.contains(name) {
                everyone.append(name)
            }
        }
        input.passengers = everyone.joined(separator: "\n")
        let allSegments = (input.items ?? []).flatMap { $0.segments ?? [] }
        let allTickets = (input.items ?? []).flatMap { $0.tickets ?? [] }
        if (input.items ?? []).contains(where: { $0.segments != nil }) { input.segments = allSegments }
        if (input.items ?? []).contains(where: { $0.tickets != nil }) { input.tickets = allTickets }
        return input
    }
}

// MARK: - Money in and out

/// "Customer paid" or "Pay a supplier", in the cash box's currency, settling a
/// balance in the same or another currency at a rate people can change.
public struct PaymentDraft: Equatable, Sendable {
    public enum Kind: Sendable { case customerPaid, paySupplier }

    public let kind: Kind
    /// The rates to start from: today's, with a booking's agreed rates on top.
    public let startRates: Rates
    public private(set) var accountCurrency: Currency
    public private(set) var appliedCurrency: Currency
    public private(set) var amountText = ""
    public private(set) var rateText = ""
    public private(set) var appliedText = ""
    private var rate: Double = 0

    public init(kind: Kind, accountCurrency: Currency, appliedCurrency: Currency, today: Rates, agreed: Rates? = nil) {
        self.kind = kind
        self.startRates = today.merging(agreed ?? [:]) { _, agreed in agreed }
        self.accountCurrency = accountCurrency
        self.appliedCurrency = appliedCurrency
        resetRate()
    }

    public var isCrossCurrency: Bool { accountCurrency != appliedCurrency }
    public var pair: Exchange.Pair { Exchange.pair(accountCurrency, appliedCurrency, rates: startRates) }
    public var amount: Int? { typedAmount(amountText, accountCurrency) }
    public var applied: Int? { isCrossCurrency ? typedAmount(appliedText, appliedCurrency) : amount }

    public mutating func setAccountCurrency(_ c: Currency) {
        guard c != accountCurrency else { return }
        accountCurrency = c
        resetRate()
    }

    public mutating func setAppliedCurrency(_ c: Currency) {
        guard c != appliedCurrency else { return }
        appliedCurrency = c
        resetRate()
    }

    /// A new pair of currencies starts from the rate for it.
    mutating func resetRate() {
        rate = pair.rate
        rateText = isCrossCurrency ? Exchange.rateText(rate) : ""
        recomputeApplied()
    }

    public mutating func setAmount(_ text: String) {
        amountText = text
        recomputeApplied()
    }

    public mutating func setRate(_ text: String) {
        rateText = text
        guard let r = Exchange.parseRate(text) else { return }
        rate = r
        recomputeApplied()
    }

    /// Typing what it pays off works the rate out backwards.
    public mutating func setApplied(_ text: String) {
        appliedText = text
        guard isCrossCurrency, let a = amount, a > 0, let v = typedAmount(text, appliedCurrency), v > 0 else { return }
        rate = pair.major == accountCurrency ? Double(v) / Double(a) : Double(a) / Double(v)
        rateText = Exchange.rateText(rate)
    }

    mutating func recomputeApplied() {
        guard isCrossCurrency, let a = amount, rate > 0 else { return }
        let v = Exchange.convert(a, from: accountCurrency, to: appliedCurrency, major: pair.major, rate: rate)
        appliedText = amountFieldText(v, appliedCurrency)
    }

    /// Today's rate for the pair, to show beside the one being used.
    public var todaysRate: Double { pair.rate }

    public func input(date: String, moneyAccountId: Int, partyId: Int, bookingId: Int? = nil, reference: String = "", memo: String = "") -> VoucherInput? {
        guard let amount, amount > 0 else { return nil }
        if isCrossCurrency { guard let a = applied, a > 0 else { return nil } }
        let ref = reference.isEmpty ? nil : reference
        let note = memo.isEmpty ? nil : memo
        let appliedAmount = isCrossCurrency ? applied : nil
        switch kind {
        case .customerPaid:
            return .receipt(date: date, moneyAccountId: moneyAccountId, amount: amount, partyId: partyId, bookingId: bookingId,
                            appliedCurrency: appliedCurrency, appliedAmount: appliedAmount, reference: ref, memo: note)
        case .paySupplier:
            return .supplierPayment(date: date, moneyAccountId: moneyAccountId, amount: amount, partyId: partyId,
                                    appliedCurrency: appliedCurrency, appliedAmount: appliedAmount, reference: ref, memo: note)
        }
    }
}

// MARK: - Refunds

/// A refund on a booking: what the supplier gives back, what the customer gets back.
public struct RefundDraft: Equatable, Sendable {
    public var date: String
    public var supplierText = ""
    public var customerText = ""
    public var note = ""
    /// Hand the customer their money now (people with the cash only).
    public var payBack: Bool
    public var payFrom: Int?

    public let priceCurrency: Currency
    public let costCurrency: Currency
    public let hasSupplier: Bool
    /// What's left of the price after earlier refunds: the most the customer can get back.
    public let leftPrice: Int
    /// What's left of the cost; nil for sales agents, who don't see it.
    public let leftCost: Int?
    let rates: Rates

    public init(booking d: BookingDetail, today: String, todayRates: Rates, handsCash: Bool) {
        let b = d.booking
        date = today
        priceCurrency = b.priceCurrency
        costCurrency = b.costCurrency
        hasSupplier = b.supplierId != nil
        leftPrice = b.price - b.refundedPrice
        leftCost = b.cost.map { $0 - (b.refundedCost ?? 0) }
        rates = todayRates.merging(b.rates ?? [:]) { _, agreed in agreed }
        // Nothing paid means nothing to hand back.
        payBack = handsCash && d.received != 0
    }

    public var supplierAmount: Int { hasSupplier ? (typedAmount(supplierText, costCurrency) ?? 0) : 0 }
    public var customerAmount: Int { typedAmount(customerText, priceCurrency) ?? 0 }

    /// What the refund leaves with the agency (the supplier's back minus the
    /// customer's back), at the sale's rates when the two currencies differ.
    public func kept(base: Currency) -> (value: Int, currency: Currency)? {
        let sup = supplierAmount, cust = customerAmount
        guard sup != 0 || cust != 0 else { return nil }
        if priceCurrency == costCurrency { return (sup - cust, priceCurrency) }
        guard let s = Exchange.toBase(sup, costCurrency, base: base, rates: rates),
              let c = Exchange.toBase(cust, priceCurrency, base: base, rates: rates) else { return nil }
        return (s - c, base)
    }

    /// The booking's profit once this refund is in (owners and accountants).
    public func profitAfter(base: Currency) -> (value: Int, currency: Currency)? {
        guard let leftCost else { return nil }
        let price = leftPrice - customerAmount
        let cost = leftCost - supplierAmount
        if priceCurrency == costCurrency { return (price - cost, priceCurrency) }
        guard let p = Exchange.toBase(price, priceCurrency, base: base, rates: rates),
              let c = Exchange.toBase(cost, costCurrency, base: base, rates: rates) else { return nil }
        return (p - c, base)
    }

    public var problem: String? {
        if supplierAmount == 0 && customerAmount == 0 { return "Enter an amount." }
        return nil
    }

    public func input(handsCash: Bool) -> RefundInput {
        RefundInput(date: date, customerAmount: customerAmount, supplierAmount: supplierAmount, note: note,
                    payBackFrom: handsCash && payBack && customerAmount > 0 ? payFrom : nil)
    }
}

// MARK: - Report periods

public enum ReportPeriod: String, CaseIterable, Sendable {
    case thisMonth, lastMonth, thisYear, lastYear

    public var label: String {
        switch self {
        case .thisMonth: "This month"
        case .lastMonth: "Last month"
        case .thisYear: "This year"
        case .lastYear: "Last year"
        }
    }

    /// From and to, as "YYYY-MM-DD", for a given today.
    public func range(today: String) -> (from: String, to: String) {
        let y = Int(today.prefix(4)) ?? 2026
        let mo = Int(today.dropFirst(5).prefix(2)) ?? 1
        func iso(_ y: Int, _ m: Int, _ d: Int) -> String { String(format: "%04d-%02d-%02d", y, m, d) }
        func lastDay(_ y: Int, _ m: Int) -> Int {
            [31, (y % 4 == 0 && y % 100 != 0) || y % 400 == 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]
        }
        switch self {
        case .thisMonth: return (iso(y, mo, 1), today)
        case .lastMonth:
            let (py, pm) = mo == 1 ? (y - 1, 12) : (y, mo - 1)
            return (iso(py, pm, 1), iso(py, pm, lastDay(py, pm)))
        case .thisYear: return (iso(y, 1, 1), today)
        case .lastYear: return (iso(y - 1, 1, 1), iso(y - 1, 12, 31))
        }
    }
}
