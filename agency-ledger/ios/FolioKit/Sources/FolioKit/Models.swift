import Foundation

// What the server sends, as the app reads it. Amounts are whole hundredths
// (119600 USD is $1,196.00), dates are "YYYY-MM-DD", moments are ISO 8601.
// Fields only owners and accountants receive (cost, profit, other balances)
// are optional: sales agents' answers leave them out.

public typealias Balances = [String: Int]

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
    public let city: String?
    public let plan: String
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
    }

    public struct MoneyAccount: Decodable, Sendable, Identifiable {
        public let id: Int
        public let name: String
        public let currency: Currency
        public let balance: Int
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
}

// MARK: - Bookings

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
        public let notes: String?
        public let customerId: Int
        // Owners and accountants only:
        public let cost: Int?
        public let costCurrency: Currency?
        public let refundedCost: Int?
        public let profitBase: Int?
    }

    public struct Person: Decodable, Sendable {
        public let id: Int
        public let name: String
        public let phone: String?
    }

    public struct Payment: Decodable, Sendable, Identifiable {
        public let id: Int
        public let type: String
        public let number: Int
        public let date: String
        public let amount: Int
        public let currency: Currency
        public let accountName: String
        public let appliedCurrency: Currency?
        public let appliedAmount: Int?
        public let status: String
    }

    public let booking: Booking
    public let customer: Person
    public let supplier: Person?
    public let vouchers: [Payment]

    /// What the customer has paid toward this booking, in the booking's currency.
    public var received: Int {
        vouchers.filter { $0.type == "receipt" && $0.status == "active" }.reduce(0) { sum, v in
            sum + (v.appliedCurrency == booking.priceCurrency ? (v.appliedAmount ?? v.amount) : (v.currency == booking.priceCurrency ? v.amount : 0))
        }
    }

    /// What is still to collect.
    public var left: Int { max(0, booking.price - booking.refundedPrice - received) }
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

public struct Account: Decodable, Sendable, Identifiable, Hashable {
    public let id: Int
    public let name: String
    public let role: String
    public let currency: Currency?
    public let archived: Bool
}

/// "Customer paid": money in, from a customer, into a cash box or account.
public struct ReceiptInput: Encodable, Sendable {
    public let type = "receipt"
    public var date: String
    public var moneyAccountId: Int
    /// Hundredths, in the money account's currency.
    public var amount: Int
    public var partyId: Int
    public var bookingId: Int?
    /// When the money is in another currency than the booking: what it pays off.
    public var appliedCurrency: Currency?
    public var appliedAmount: Int?
    public var reference: String?
    public var memo: String?

    public init(date: String, moneyAccountId: Int, amount: Int, partyId: Int, bookingId: Int? = nil,
                appliedCurrency: Currency? = nil, appliedAmount: Int? = nil, reference: String? = nil, memo: String? = nil) {
        self.date = date
        self.moneyAccountId = moneyAccountId
        self.amount = amount
        self.partyId = partyId
        self.bookingId = bookingId
        self.appliedCurrency = appliedCurrency
        self.appliedAmount = appliedAmount
        self.reference = reference
        self.memo = memo
    }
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
