import Foundation

// What the server sends, as the app reads it. Amounts are whole hundredths
// (119600 USD is $1,196.00), dates are "YYYY-MM-DD", moments are ISO 8601.
// Fields only owners and accountants receive (cost, profit, other balances)
// are optional: sales agents' answers leave them out.

public typealias Balances = [String: Int]
/// Units of each currency per 1 US dollar, keyed by currency code.
public typealias Rates = [String: Double]

public struct Me: Decodable, Sendable {
    public struct User: Decodable, Sendable {
        public let id: Int
        public let name: String
        public let email: String
        public let role: String
        public let isPlatformAdmin: Bool
        public let mustChangePassword: Bool
    }

    public let user: User
    public let permissions: [String]
    public let company: Company
    public let subscription: Subscription
    /// Today's rates, as units of each currency per 1 US dollar ("IQD": 1460).
    public let rates: Rates
    public let today: String

    public func can(_ permission: String) -> Bool { permissions.contains(permission) }
    /// Owners and accountants: costs, profit, cash balances, reports.
    public var seesFinance: Bool { can("finance.view") }
}

public struct Company: Decodable, Sendable {
    public let id: Int
    public let name: String
    public let baseCurrency: Currency
    public let currencies: [Currency]
    public let phone: String?
    public let email: String?
    public let address: String?
    public let city: String?
    /// Printed under every invoice (bank details, terms).
    public let invoiceNote: String?
    /// When the agency's logo last changed; nil when it has none (APIClient.companyLogo).
    public let logoVersion: String?
    /// Printed documents' highlight colour, "#RRGGBB"; nil means Folio's apricot.
    public let docAccent: String?
    /// The folded corner on printed documents (nil from an older server: on).
    public let docFold: Bool?
    public let plan: String

    public var isPro: Bool { plan == "pro" }
}

public struct Subscription: Decodable, Sendable {
    public let state: String
    public let accessUntil: String
    public let daysLeft: Int
    public let writable: Bool
}

public struct PublicConfig: Decodable, Sendable {
    public let appName: String
    public let apiVersion: Int?
    public let minIosBuild: Int?
    /// Whether this server can send push notifications (it has an Apple key).
    public let push: Bool?
}

public struct SignInResult: Decodable, Sendable {
    public let token: String
    public let expiresAt: String
}

public struct SyncState: Decodable, Sendable, Equatable {
    public let version: Int
    public let changedAt: String?
}

public struct Created: Decodable, Sendable {
    public let id: Int
}

// MARK: - Home

public struct Dashboard: Decodable, Sendable {
    public struct Period: Decodable, Sendable {
        public let sales: Balances
        public let salesBase: Int
        public let grossProfitBase: Int
        public let netProfitBase: Int
    }

    public struct RecentBooking: Decodable, Sendable, Identifiable {
        public let id: Int
        public let number: Int
        public let date: String
        public let service: String
        public let description: String?
        public let price: Int
        public let priceCurrency: Currency
        public let customerName: String
        public let status: String
        /// In each currency it was sold in (older servers: nil).
        public let prices: [CurrencyTotal]?
        public let quantity: Int?
        public var totals: [CurrencyTotal] { prices ?? [CurrencyTotal(currency: priceCurrency, amount: price)] }
    }

    public struct MoneyAccount: Decodable, Sendable, Identifiable {
        public let id: Int
        public let name: String
        public let currency: Currency
        public let balance: Int
    }

    /// A customer who owes, with their phone for a WhatsApp reminder.
    public struct Debtor: Decodable, Sendable, Identifiable {
        public let id: Int
        public let name: String
        public let phone: String?
        public let balances: Balances
        /// What they owe, in the base currency at today's rates (for ordering).
        public let value: Int
    }

    public let today: String
    public let baseCurrency: Currency
    public let myBookingsToday: Int
    public let myTakingsToday: Balances
    public let recentBookings: [RecentBooking]
    // Owners and accountants only:
    public let bookingsThisMonth: Int?
    public let thisMonth: Period?
    public let receivablesBase: Int?
    public let payablesBase: Int?
    public let cashBase: Int?
    public let moneyAccounts: [MoneyAccount]?
    /// The customers who owe the most (owners and accountants; older servers: nil).
    public let topDebtors: [Debtor]?
}

// MARK: - Bookings

/// What a booking comes to in one currency; dollars and dinars are never added together.
public struct CurrencyTotal: Decodable, Sendable, Equatable, Hashable {
    public let currency: Currency
    public let amount: Int
    public let refunded: Int
    public var net: Int { amount - refunded }

    public init(currency: Currency, amount: Int, refunded: Int = 0) {
        self.currency = currency
        self.amount = amount
        self.refunded = refunded
    }

    /// Amounts added up per currency, in the order they first appear. A zero is
    /// left out beside a real amount.
    static func sum(_ parts: [(Currency, Int)]) -> [CurrencyTotal] {
        var out: [CurrencyTotal] = []
        for (currency, amount) in parts {
            if let i = out.firstIndex(where: { $0.currency == currency }) {
                out[i] = CurrencyTotal(currency: currency, amount: out[i].amount + amount)
            } else {
                out.append(CurrencyTotal(currency: currency, amount: amount))
            }
        }
        let real = out.filter { $0.amount != 0 }
        return real.isEmpty ? Array(out.prefix(1)) : real
    }
}

public struct BookingRow: Decodable, Sendable, Identifiable, Hashable {
    public let id: Int
    public let number: Int
    public let date: String
    public let service: String
    public let status: String
    public let description: String?
    public let passengers: String?
    public let reference: String?
    public let travelDate: String?
    public let price: Int
    public let priceCurrency: Currency
    public let refundedPrice: Int
    public let customerId: Int
    public let customerName: String
    public let supplierName: String?
    public let agentName: String?
    // Owners and accountants only:
    public let cost: Int?
    public let costCurrency: Currency?
    public let profitBase: Int?
    /// In each currency it was sold in (older servers: nil).
    public let prices: [CurrencyTotal]?
    /// How many were sold, for a booking of one item.
    public let quantity: Int?

    public var totals: [CurrencyTotal] { prices ?? [CurrencyTotal(currency: priceCurrency, amount: price, refunded: refundedPrice)] }
    public var isVoid: Bool { status == "void" }
    public var ref: String { "B-\(number)" }
}

public struct BookingList: Decodable, Sendable {
    public let rows: [BookingRow]
    public let count: Int
}

public struct BookingDetail: Decodable, Sendable {
    public struct Booking: Decodable, Sendable {
        public let id: Int
        public let number: Int
        public let date: String
        public let service: String
        public let status: String
        public let voidReason: String?
        public let description: String?
        public let passengers: String?
        public let reference: String?
        public let travelDate: String?
        public let returnDate: String?
        public let price: Int
        public let priceCurrency: Currency
        public let refundedPrice: Int
        public let costCurrency: Currency
        public let notes: String?
        /// The rates the sale was agreed at, when any were recorded.
        public let rates: Rates?
        public let customerId: Int
        public let supplierId: Int?
        public let agentId: Int?
        public let createdAt: String?
        // The trip beyond the sale (older servers: nil).
        public let segments: [Segment]?
        public let tickets: [Ticket]?
        public let passports: [Passport]?
        /// Visas: received, submitted, approved, rejected or delivered.
        public let visaStatus: String?
        public let visaStatusAt: String?
        // Owners and accountants only:
        public let cost: Int?
        public let refundedCost: Int?
        public let profitBase: Int?
        /// The totals in each currency; price and cost above are only those in the first (older servers: nil).
        public let prices: [CurrencyTotal]?
        public let costs: [CurrencyTotal]?

        public var isActive: Bool { status == "active" }
        public var ref: String { "B-\(number)" }
    }

    public struct Person: Decodable, Sendable {
        public let id: Int
        public let name: String
        public let phone: String?
        public let email: String?
    }

    /// One thing sold in a booking: a ticket, a hotel, a visa…, one or several of it, in its own currencies.
    public struct Item: Decodable, Sendable, Identifiable {
        public let id: Int
        public let service: String
        public let description: String?
        /// Who this item is for, one per line (older servers: nil, the booking's).
        public let passengers: String?
        /// A ticket's flights and ticket numbers (older servers: nil).
        public let segments: [Segment]?
        public let tickets: [Ticket]?
        public let reference: String?
        public let travelDate: String?
        public let returnDate: String?
        public let supplierId: Int?
        public let supplierName: String?
        /// For all of them together.
        public let price: Int
        public let refundedPrice: Int
        /// How many were sold, and the item's own currencies (older servers: nil).
        public let quantity: Int?
        public let priceCurrency: Currency?
        public let costCurrency: Currency?
        public var count: Int { max(1, quantity ?? 1) }
        // Owners and accountants only:
        public let cost: Int?
        public let refundedCost: Int?
        public let profitBase: Int?
    }

    public struct Agent: Decodable, Sendable {
        public let id: Int
        public let name: String
    }

    public struct Refund: Decodable, Sendable, Identifiable {
        public let id: Int
        public let date: String
        public let customerAmount: Int
        /// Owners and accountants only.
        public let supplierAmount: Int?
        public let note: String?
        /// The refunded item's currency (older servers: nil, the booking's).
        public let customerCurrency: Currency?
    }

    public struct Payment: Decodable, Sendable, Identifiable {
        public let id: Int
        public let type: String
        public let number: Int
        public let date: String
        public let amount: Int
        public let currency: Currency
        public let accountName: String
        public let partyId: Int?
        public let appliedCurrency: Currency?
        public let appliedAmount: Int?
        public let status: String

        public var ref: String { VoucherKind.ref(type, number) }
    }

    public let booking: Booking
    public let customer: Person
    public let supplier: Person?
    /// What was sold (older servers: nil, the booking is its one item).
    public let items: [Item]?
    /// Two tickets, a hotel and a visa…: the app shows them, and leaves editing
    /// and refunds to the website, where each item has its own form.
    public var hasSeveralItems: Bool { (items?.count ?? 0) > 1 }
    public let agent: Agent?
    public let refunds: [Refund]
    public let vouchers: [Payment]

    /// What was sold, in each currency.
    public var prices: [CurrencyTotal] {
        booking.prices ?? [CurrencyTotal(currency: booking.priceCurrency, amount: booking.price, refunded: booking.refundedPrice)]
    }
    /// What it cost, in each currency; nil for sales agents.
    public var costs: [CurrencyTotal]? {
        booking.costs ?? booking.cost.map { [CurrencyTotal(currency: booking.costCurrency, amount: $0, refunded: booking.refundedCost ?? 0)] }
    }

    /// One currency of the booking: what it comes to, what came in, what is left.
    public struct Due: Sendable, Equatable, Hashable {
        public let currency: Currency
        public let net: Int
        public let received: Int
        public var left: Int { max(0, net - received) }
    }
    /// Each currency is settled on its own: dollars paid leave the dinars still owed.
    public var dues: [Due] { prices.map { Due(currency: $0.currency, net: $0.net, received: received(in: $0.currency)) } }
    /// The currencies with something still to collect.
    public var owing: [Due] { dues.filter { $0.left > 0 } }

    /// What the customer has paid for this booking in the booking's own currency.
    public var received: Int { received(in: booking.priceCurrency) }

    /// What the customer has paid for this booking in a currency, less anything
    /// handed back to them (the website's rule).
    public func received(in currency: Currency) -> Int {
        vouchers.filter { $0.status == "active" && $0.partyId == customer.id && $0.appliedCurrency == currency }
            .reduce(0) { sum, v in
                sum + (v.type == "receipt" ? 1 : v.type == "payment" ? -1 : 0) * (v.appliedAmount ?? 0)
            }
    }

    /// The price less refunds: what the customer owes for this booking in all.
    public var due: Int { booking.price - booking.refundedPrice }

    /// What is still to collect.
    public var left: Int { max(0, due - received) }
}

// MARK: - People and money

public struct Party: Decodable, Sendable, Identifiable, Hashable {
    public let id: Int
    public let kind: String
    public let name: String
    public let phone: String?
    public let archived: Bool
    public let balances: Balances
}

/// A customer or supplier on their own page.
public struct PartyDetail: Decodable, Sendable, Identifiable {
    public let id: Int
    public let kind: String
    public let name: String
    public let category: String?
    public let phone: String?
    public let email: String?
    public let notes: String?
    /// Customers: what they owe you (positive). Suppliers: what you owe them.
    public let balances: Balances
    public let bookings: Int
    public let lastBooking: String?
}

public struct NewParty: Encodable, Sendable {
    public var kind: String
    public var name: String
    public var phone: String?

    public init(kind: String, name: String, phone: String? = nil) {
        self.kind = kind
        self.name = name
        self.phone = phone
    }
}

public struct Account: Decodable, Sendable, Identifiable, Hashable {
    public let id: Int
    public let code: String?
    public let name: String
    /// "money" (cash boxes, banks, wallets), "expense", "revenue", "cost"…
    public let role: String
    public let currency: Currency?
    public let archived: Bool
    /// Owners and accountants only.
    public let balances: Balances?

    /// A cash box's money, in its own currency.
    public var balance: Int? { currency.flatMap { balances?[$0.rawValue] } ?? (balances == nil ? nil : 0) }
}

/// Someone in the agency, for "Sold by".
public struct StaffMember: Decodable, Sendable, Identifiable, Hashable {
    public let id: Int
    public let name: String
    public let role: String
    public let active: Bool
}

// MARK: - Saving

/// A booking as it is saved, new or edited.
public struct BookingInput: Encodable, Sendable, Equatable {
    public var date: String
    public var service: String
    public var customerId: Int
    public var supplierId: Int?
    public var description: String
    public var passengers: String
    public var reference: String
    public var travelDate: String?
    public var returnDate: String?
    public var price: Int
    public var priceCurrency: Currency
    public var cost: Int
    public var costCurrency: Currency
    public var agentId: Int?
    public var notes: String
    /// The rates the sale was made at (always sent, agreed or today's).
    public var rates: Rates
    /// Flights, tickets and passports. Left nil, they're not sent, and the booking keeps
    /// what it has (flights or passports added on the website stay).
    public var segments: [Segment]? = nil
    public var tickets: [Ticket]? = nil
    public var passports: [Passport]? = nil
    /// Everything sold, each with its quantity and currencies. The fields above
    /// describe the booking for servers that know one item per booking.
    public var items: [Item]? = nil

    /// One thing sold: how many, in its own currencies.
    public struct Item: Encodable, Sendable, Equatable {
        public var service: String
        public var description: String
        public var passengers: String
        public var reference: String
        public var travelDate: String?
        public var returnDate: String?
        public var supplierId: Int?
        public var quantity: Int
        /// For all of them together.
        public var price: Int
        public var priceCurrency: Currency
        public var cost: Int
        public var costCurrency: Currency
        /// A ticket's flights and ticket numbers; nil keeps what it has.
        public var segments: [Segment]? = nil
        public var tickets: [Ticket]? = nil

        enum CodingKeys: String, CodingKey {
            case service, description, passengers, reference, travelDate, returnDate, supplierId
            case quantity, price, priceCurrency, cost, costCurrency, segments, tickets
        }

        public func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            try c.encode(service, forKey: .service)
            try c.encode(description, forKey: .description)
            try c.encode(passengers, forKey: .passengers)
            try c.encode(reference, forKey: .reference)
            try c.encode(travelDate, forKey: .travelDate)
            try c.encode(returnDate, forKey: .returnDate)
            try c.encode(supplierId, forKey: .supplierId)
            try c.encode(quantity, forKey: .quantity)
            try c.encode(price, forKey: .price)
            try c.encode(priceCurrency, forKey: .priceCurrency)
            try c.encode(cost, forKey: .cost)
            try c.encode(costCurrency, forKey: .costCurrency)
            try c.encodeIfPresent(segments, forKey: .segments)
            try c.encodeIfPresent(tickets, forKey: .tickets)
        }
    }

    // Nulls are sent as null, so an edit can clear a supplier or a date.
    enum CodingKeys: String, CodingKey {
        case date, service, customerId, supplierId, description, passengers, reference, travelDate, returnDate
        case price, priceCurrency, cost, costCurrency, agentId, notes, rates
        case segments, tickets, passports, items
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(date, forKey: .date)
        try c.encode(service, forKey: .service)
        try c.encode(customerId, forKey: .customerId)
        try c.encode(supplierId, forKey: .supplierId)
        try c.encode(description, forKey: .description)
        try c.encode(passengers, forKey: .passengers)
        try c.encode(reference, forKey: .reference)
        try c.encode(travelDate, forKey: .travelDate)
        try c.encode(returnDate, forKey: .returnDate)
        try c.encode(price, forKey: .price)
        try c.encode(priceCurrency, forKey: .priceCurrency)
        try c.encode(cost, forKey: .cost)
        try c.encode(costCurrency, forKey: .costCurrency)
        try c.encode(agentId, forKey: .agentId)
        try c.encode(notes, forKey: .notes)
        try c.encode(rates, forKey: .rates)
        try c.encodeIfPresent(segments, forKey: .segments)
        try c.encodeIfPresent(tickets, forKey: .tickets)
        try c.encodeIfPresent(passports, forKey: .passports)
        try c.encodeIfPresent(items, forKey: .items)
    }
}

/// A refund on a booking.
public struct RefundInput: Encodable, Sendable, Equatable {
    public var date: String
    /// What the customer gets back, in the booking's price currency.
    public var customerAmount: Int
    /// What the supplier gives back, in the booking's cost currency.
    public var supplierAmount: Int
    public var note: String
    /// Hand the customer's money back now, from this cash box.
    public var payBackFrom: Int?

    public init(date: String, customerAmount: Int, supplierAmount: Int, note: String = "", payBackFrom: Int? = nil) {
        self.date = date
        self.customerAmount = customerAmount
        self.supplierAmount = supplierAmount
        self.note = note
        self.payBackFrom = payBackFrom
    }
}

public struct RefundResult: Decodable, Sendable {
    public let id: Int
    /// The payment that handed the money back, when it was handed back now.
    public let voucherId: Int?
}

public struct VoidInput: Encodable, Sendable {
    public var reason: String
    public init(reason: String) { self.reason = reason }
}

/// Money in or out of a cash box or account: "Customer paid" (receipt),
/// "Pay a supplier" (payment) or "Pay an expense" (expense).
public struct VoucherInput: Encodable, Sendable, Equatable {
    public var type: String
    public var date: String
    public var moneyAccountId: Int
    /// Hundredths, in the money account's currency.
    public var amount: Int
    /// Receipts and payments: the customer or supplier.
    public var partyId: Int?
    public var bookingId: Int?
    /// When the money is in another currency than the balance it settles:
    /// which balance, and how much of it.
    public var appliedCurrency: Currency?
    public var appliedAmount: Int?
    /// Expenses: what it was for.
    public var expenseAccountId: Int?
    public var reference: String?
    public var memo: String?

    /// "Customer paid".
    public static func receipt(date: String, moneyAccountId: Int, amount: Int, partyId: Int, bookingId: Int? = nil,
                               appliedCurrency: Currency? = nil, appliedAmount: Int? = nil,
                               reference: String? = nil, memo: String? = nil) -> VoucherInput {
        VoucherInput(type: "receipt", date: date, moneyAccountId: moneyAccountId, amount: amount, partyId: partyId,
                     bookingId: bookingId, appliedCurrency: appliedCurrency, appliedAmount: appliedAmount,
                     reference: reference, memo: memo)
    }

    /// "Pay a supplier".
    public static func supplierPayment(date: String, moneyAccountId: Int, amount: Int, partyId: Int,
                                       appliedCurrency: Currency? = nil, appliedAmount: Int? = nil,
                                       reference: String? = nil, memo: String? = nil) -> VoucherInput {
        VoucherInput(type: "payment", date: date, moneyAccountId: moneyAccountId, amount: amount, partyId: partyId,
                     appliedCurrency: appliedCurrency, appliedAmount: appliedAmount, reference: reference, memo: memo)
    }

    /// "Pay an expense": rent, salaries, electricity…
    public static func expense(date: String, moneyAccountId: Int, amount: Int, expenseAccountId: Int,
                               reference: String? = nil, memo: String? = nil) -> VoucherInput {
        VoucherInput(type: "expense", date: date, moneyAccountId: moneyAccountId, amount: amount,
                     expenseAccountId: expenseAccountId, reference: reference, memo: memo)
    }

    public init(type: String, date: String, moneyAccountId: Int, amount: Int, partyId: Int? = nil, bookingId: Int? = nil,
                appliedCurrency: Currency? = nil, appliedAmount: Int? = nil, expenseAccountId: Int? = nil,
                reference: String? = nil, memo: String? = nil) {
        self.type = type
        self.date = date
        self.moneyAccountId = moneyAccountId
        self.amount = amount
        self.partyId = partyId
        self.bookingId = bookingId
        self.appliedCurrency = appliedCurrency
        self.appliedAmount = appliedAmount
        self.expenseAccountId = expenseAccountId
        self.reference = reference
        self.memo = memo
    }
}

public enum VoucherKind {
    /// "R-12" for receipts, "P-" payments, "E-" expenses, "T-" transfers.
    public static func ref(_ type: String, _ number: Int) -> String {
        let prefix = ["receipt": "R", "payment": "P", "expense": "E", "transfer": "T"][type] ?? "V"
        return "\(prefix)-\(number)"
    }
}

/// A receipt, payment, expense or transfer, as listed.
public struct VoucherRow: Decodable, Sendable, Identifiable, Hashable {
    public let id: Int
    public let type: String
    public let number: Int
    public let date: String
    public let status: String
    public let moneyAccountName: String
    public let currency: Currency
    public let amount: Int
    public let partyName: String?
    public let partyKind: String?
    public let appliedCurrency: Currency?
    public let appliedAmount: Int?
    public let counterAccountName: String?
    public let counterCurrency: Currency?
    public let counterAmount: Int?
    public let bookingId: Int?
    public let bookingNumber: Int?
    public let reference: String?
    public let memo: String?
    public let createdBy: String?

    public var ref: String { VoucherKind.ref(type, number) }
    public var isVoid: Bool { status == "void" }
}

public struct VoucherList: Decodable, Sendable {
    public let rows: [VoucherRow]
    public let count: Int
}

// MARK: - Statements and reports

public struct Statement: Decodable, Sendable {
    public struct PartyInfo: Decodable, Sendable {
        public let id: Int
        public let name: String
        public let kind: String
        public let phone: String?
        public let email: String?
    }

    public struct Line: Decodable, Sendable, Hashable {
        public let date: String
        public let ref: String
        public let description: String
        public let increase: Int
        public let decrease: Int
        public let balance: Int
    }

    public struct Section: Decodable, Sendable, Identifiable {
        public let currency: Currency
        public let opening: Int
        public let closing: Int
        public let increase: Int
        public let decrease: Int
        public let lines: [Line]

        public var id: String { currency.rawValue }
    }

    public let party: PartyInfo
    public let from: String
    public let to: String
    public let sections: [Section]
}

/// The profit report: sales, what they cost, office expenses, profit. In the
/// base currency, each amount counted at the rate of its own day.
public struct ProfitReport: Decodable, Sendable {
    public struct Amount: Decodable, Sendable {
        public let base: Int
    }

    public struct Row: Decodable, Sendable, Identifiable {
        public let accountId: Int
        public let name: String
        public let base: Int

        public var id: Int { accountId }
    }

    public struct Section: Decodable, Sendable {
        public let rows: [Row]
        public let total: Amount
    }

    public let from: String
    public let to: String
    public let baseCurrency: Currency
    public let income: Section
    public let cost: Section
    public let grossProfit: Amount
    public let expenses: Section
    public let exchangeResult: Int
    public let netProfit: Int
    public let refundsKept: Int
}

/// Sales and profit for each service.
public struct SalesReport: Decodable, Sendable {
    public struct Row: Decodable, Sendable, Identifiable {
        public let label: String
        public let bookings: Int
        public let salesBase: Int
        public let profitBase: Int

        public var id: String { label }
    }

    public let from: String
    public let to: String
    public let baseCurrency: Currency
    public let rows: [Row]
}

public struct Device: Decodable, Sendable, Identifiable {
    public let id: Int
    public let kind: String
    public let device: String?
    public let createdAt: String
    public let lastUsedAt: String?
    public let current: Bool
}

/// The services a booking can be for, with the short English labels the web
/// app uses (look them up with `Localizer.t`).
public enum Service {
    public static let labels: [String: String] = [
        "flight": "Flight", "change": "Ticket change", "hotel": "Hotel", "visa": "Visa",
        "umrah_hajj": "Umrah/Hajj", "package": "Package", "transport": "Transport",
        "insurance": "Insurance", "other": "Other",
    ]

    public static func label(_ key: String) -> String { labels[key] ?? key }
}
