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

    public func customers(search: String? = nil) async throws -> Fetched<[Party]> {
        struct Answer: Decodable { let parties: [Party] }
        let answer = try await fetch("/parties", query: ["kind": "customer", "q": search?.isEmpty == false ? search : nil], as: Answer.self)
        return Fetched(value: answer.value.parties, fromCache: answer.fromCache, savedAt: answer.savedAt)
    }

    /// Cash boxes, bank accounts and wallets money can be received into.
    public func moneyAccounts() async throws -> [Account] {
        struct Answer: Decodable { let accounts: [Account] }
        return try await get("/accounts", as: Answer.self).accounts.filter { $0.role == "money" && !$0.archived }
    }

    /// "Customer paid". Keep `idempotencyKey` for as long as the form is
    /// open, so pressing Save twice, or a retry on a bad connection, records
    /// the payment once.
    @discardableResult
    public func recordReceipt(_ input: ReceiptInput, idempotencyKey: String) async throws -> Created {
        try await send("POST", "/vouchers", body: input, idempotencyKey: idempotencyKey)
    }
}
