import Foundation

/// The calls the app makes, typed. Paths are the website's own API, so the
/// app and the website always show the same books.
extension APIClient {
    // MARK: Signing in

    /// Sign in and keep the token. `device` is what the person will see in
    /// their list of signed-in devices ("Aram's iPhone").
    @discardableResult
    public func signIn(email: String, password: String, device: String) async throws -> SignInResult {
        struct Body: Encodable { let email, password, device: String }
        let result: SignInResult = try await send("POST", "/auth/token", body: Body(email: email, password: password, device: device))
        tokens.save(result.token)
        // Screens open on saved copies: none may be from someone else's sign-in.
        cache?.clear()
        return result
    }

    /// Sign this device out (the token stops working) and forget it.
    public func signOut() async {
        _ = try? await send("POST", "/auth/logout", body: NoBody(), as: Ignored.self)
        tokens.save(nil)
        cache?.clear()
    }

    public var isSignedIn: Bool { tokens.load() != nil }

    public func publicConfig() async throws -> PublicConfig {
        try await get("/public-config")
    }

    public func me() async throws -> Me {
        try await get("/me")
    }

    /// Choose a new password. After signing in with a temporary one (someone
    /// else set it), `current` isn't needed.
    public func changePassword(to new: String, current: String? = nil) async throws {
        struct Body: Encodable { let newPassword: String; let currentPassword: String? }
        try await send("POST", "/me/password", body: Body(newPassword: new, currentPassword: current), as: Ignored.self)
    }

    /// The agency's logo (PNG, JPEG or WebP bytes), or nil when it has none.
    /// Pass `company.logoVersion`: each version is its own cached answer, so a
    /// PDF made offline still has the logo.
    public func companyLogo(version: String) async throws -> Data? {
        struct Answer: Decodable { let logo: String? }
        let answer = try await get("/company/logo", query: ["v": version], as: Answer.self)
        return answer.logo.flatMap(Documents.imageData(fromDataURL:))
    }

    public func devices() async throws -> [Device] {
        struct Answer: Decodable { let devices: [Device] }
        return try await get("/me/devices", as: Answer.self).devices
    }

    // MARK: Staying in step

    /// The company's change counter: when it moves, something changed
    /// (here, on the website or on another phone) and screens should refresh.
    public func syncState() async throws -> SyncState {
        try await get("/sync")
    }

    // MARK: Books

    public func dashboard() async throws -> Fetched<Dashboard> {
        try await fetch("/dashboard")
    }

    public func bookings(search: String? = nil, limit: Int = 50, offset: Int = 0) async throws -> Fetched<BookingList> {
        try await fetch("/bookings", query: ["q": search?.isEmpty == false ? search : nil, "limit": String(limit), "offset": String(offset)])
    }

    public func booking(_ id: Int) async throws -> Fetched<BookingDetail> {
        try await fetch("/bookings/\(id)")
    }

    /// A reservation pasted from Amadeus, Galileo or Sabre, read into what a
    /// booking needs. `date` places dates without a year (the booking's date).
    public func readPnr(_ text: String, date: String? = nil) async throws -> PnrResult {
        struct Body: Encodable { let text: String; let date: String? }
        return try await send("POST", "/pnr", body: Body(text: text, date: date))
    }

    /// Move a visa application to another stage (no money changes).
    public func setVisaStage(bookingId: Int, _ stage: String) async throws {
        struct Body: Encodable { let status: String }
        try await send("POST", "/bookings/\(bookingId)/visa", body: Body(status: stage), as: Ignored.self)
    }

    /// Customers or suppliers, with what each owes (or is owed).
    /// Customers or suppliers, each with its balances. Every one is listed,
    /// new or settled ones included; `owingOnly` keeps just those with a
    /// balance (the server's `withBalance`, the website's "who owes" filter).
    public func parties(kind: String, search: String? = nil, limit: Int = 100, owingOnly: Bool = false) async throws -> Fetched<[Party]> {
        struct Answer: Decodable { let parties: [Party] }
        let answer = try await fetch("/parties", query: [
            "kind": kind, "q": search?.isEmpty == false ? search : nil, "withBalance": owingOnly ? "1" : nil, "limit": String(limit),
        ], as: Answer.self)
        return Fetched(value: answer.value.parties, fromCache: answer.fromCache, savedAt: answer.savedAt)
    }

    public func customers(search: String? = nil) async throws -> Fetched<[Party]> {
        try await parties(kind: "customer", search: search)
    }

    public func party(_ id: Int) async throws -> Fetched<PartyDetail> {
        try await fetch("/parties/\(id)")
    }

    /// A new customer or supplier, added from a form.
    public func createParty(_ input: NewParty, idempotencyKey: String = APIClient.newIdempotencyKey()) async throws -> Created {
        try await send("POST", "/parties", body: input, idempotencyKey: idempotencyKey)
    }

    /// Everything with one customer or supplier between two dates, with running balances.
    public func statement(partyId: Int, from: String, to: String) async throws -> Fetched<Statement> {
        try await fetch("/parties/\(partyId)/statement", query: ["from": from, "to": to])
    }

    /// All accounts; with balances for owners and accountants.
    public func accounts() async throws -> Fetched<[Account]> {
        struct Answer: Decodable { let accounts: [Account] }
        let answer = try await fetch("/accounts", as: Answer.self)
        return Fetched(value: answer.value.accounts, fromCache: answer.fromCache, savedAt: answer.savedAt)
    }

    /// Cash boxes, bank accounts and wallets money can be received into or paid from.
    public func moneyAccounts() async throws -> [Account] {
        try await accounts().value.filter { $0.role == "money" && !$0.archived }
    }

    /// Rent, salaries, electricity…: what an expense can be for.
    public func expenseAccounts() async throws -> [Account] {
        try await accounts().value.filter { $0.role == "expense" && !$0.archived }
    }

    /// The agency's people, for "Sold by".
    public func staff() async throws -> [StaffMember] {
        struct Answer: Decodable { let users: [StaffMember] }
        return try await get("/users", as: Answer.self).users
    }

    // MARK: Bookings

    /// Save a new booking, or changes to one (`id`). Returns the booking's id.
    @discardableResult
    public func saveBooking(_ input: BookingInput, id: Int? = nil, idempotencyKey: String) async throws -> Int {
        if let id {
            try await send("PUT", "/bookings/\(id)", body: input, idempotencyKey: idempotencyKey, as: Ignored.self)
            return id
        }
        let created: Created = try await send("POST", "/bookings", body: input, idempotencyKey: idempotencyKey)
        return created.id
    }

    /// Delete a booking entered by mistake. It comes out of every balance; a
    /// crossed-out copy stays in the history.
    public func deleteBooking(_ id: Int, reason: String, idempotencyKey: String) async throws {
        try await send("POST", "/bookings/\(id)/void", body: VoidInput(reason: reason), idempotencyKey: idempotencyKey, as: Ignored.self)
    }

    @discardableResult
    public func refund(bookingId: Int, _ input: RefundInput, idempotencyKey: String) async throws -> RefundResult {
        try await send("POST", "/bookings/\(bookingId)/refunds", body: input, idempotencyKey: idempotencyKey)
    }

    // MARK: Money in and out

    /// "Customer paid", "Pay a supplier" or "Pay an expense". Keep
    /// `idempotencyKey` for as long as the form is open, so pressing Save
    /// twice, or a retry on a bad connection, records it once.
    @discardableResult
    public func recordVoucher(_ input: VoucherInput, idempotencyKey: String) async throws -> Created {
        try await send("POST", "/vouchers", body: input, idempotencyKey: idempotencyKey)
    }

    /// Recent money in and out. Sales agents see only the payments they took.
    public func vouchers(type: String? = nil, limit: Int = 30) async throws -> Fetched<VoucherList> {
        try await fetch("/vouchers", query: ["type": type, "limit": String(limit), "status": "active"])
    }

    public func voucher(_ id: Int) async throws -> VoucherRow {
        struct Answer: Decodable { let voucher: VoucherRow }
        return try await get("/vouchers/\(id)", as: Answer.self).voucher
    }

    // MARK: Reports (owners and accountants)

    public func profitReport(from: String, to: String) async throws -> Fetched<ProfitReport> {
        try await fetch("/reports/pnl", query: ["from": from, "to": to])
    }

    public func salesByService(from: String, to: String) async throws -> Fetched<SalesReport> {
        try await fetch("/reports/sales", query: ["from": from, "to": to, "groupBy": "service"])
    }

    // MARK: Notifications

    /// Turn on push notifications for this sign-in. `token` is the device
    /// token from Apple as hex; `sandbox` for builds run from Xcode.
    public func registerPush(token: String, sandbox: Bool, language: Language) async throws {
        struct Body: Encodable { let token, environment, language: String }
        try await send("PUT", "/me/push", body: Body(token: token, environment: sandbox ? "sandbox" : "production", language: language.rawValue), as: Ignored.self)
    }

    public func unregisterPush() async throws {
        try await send("DELETE", "/me/push", body: NoBody(), as: Ignored.self)
    }
}
