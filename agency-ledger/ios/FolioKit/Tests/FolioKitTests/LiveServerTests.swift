import Foundation
import Testing
@testable import FolioKit

/// Against a real Folio server, when one is given:
///
///   FOLIO_TEST_URL=http://localhost:3000 FOLIO_TEST_EMAIL=demo@agencyledger.test \
///   FOLIO_TEST_PASSWORD=demo-password swift test
///
/// (`npm run seed-demo` makes that account.) Skipped otherwise.
@Suite(.enabled(if: ProcessInfo.processInfo.environment["FOLIO_TEST_URL"] != nil))
struct LiveServerTests {
    let env = ProcessInfo.processInfo.environment

    func client() -> APIClient {
        APIClient(baseURL: URL(string: env["FOLIO_TEST_URL"]!)!, tokens: MemoryTokenStore(), clientInfo: ClientInfo(version: "1.0", build: 1))
    }

    @Test func theAppsWholeRound() async throws {
        let api = client()
        try await api.signIn(email: env["FOLIO_TEST_EMAIL"] ?? "", password: env["FOLIO_TEST_PASSWORD"] ?? "", device: "FolioKit test")

        let me = try await api.me()
        #expect(me.user.email == env["FOLIO_TEST_EMAIL"])
        #expect(me.seesFinance)
        let devices = try await api.devices()
        #expect(devices.contains { $0.current && $0.kind == "app" && $0.device == "FolioKit test" })

        let home = try await api.dashboard().value
        #expect(home.thisMonth != nil, "owners see this month's figures")
        let list = try await api.bookings(limit: 5).value
        #expect(!list.rows.isEmpty)
        let detail = try await api.booking(list.rows[0].id).value
        #expect(detail.booking.number == list.rows[0].number)
        let customers = try await api.customers().value
        #expect(!customers.isEmpty)
        let accounts = try await api.moneyAccounts()
        let cash = try #require(accounts.first { $0.currency == detail.booking.priceCurrency })

        // A payment sent twice with one key is recorded once; other devices
        // see the change counter move by one.
        let before = try await api.syncState().version
        let input = ReceiptInput(date: me.today, moneyAccountId: cash.id, amount: 100, partyId: detail.booking.customerId,
                                 bookingId: detail.booking.id, memo: "FolioKit live test")
        let key = APIClient.newIdempotencyKey()
        let first = try await api.recordReceipt(input, idempotencyKey: key)
        let again = try await api.recordReceipt(input, idempotencyKey: key)
        #expect(first.id == again.id)
        #expect(try await api.syncState().version == before + 1)
        let after = try await api.booking(detail.booking.id).value
        #expect(after.vouchers.filter { $0.id == first.id }.count == 1)

        await api.signOut()
        await #expect(throws: APIError.signedOut) { try await api.me() }
    }

    @Test func wrongPasswordIsAPlainError() async {
        await #expect(throws: APIError.server(status: 401, message: "Email or password is incorrect.", code: nil)) {
            try await client().signIn(email: env["FOLIO_TEST_EMAIL"] ?? "", password: "not the password", device: "x")
        }
    }
}
