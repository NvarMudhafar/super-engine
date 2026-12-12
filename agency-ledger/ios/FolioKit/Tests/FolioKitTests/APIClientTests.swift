import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
import Testing
@testable import FolioKit

/// A server stand-in: answers from a script and remembers what it was sent.
final class ScriptedTransport: HTTPTransport, @unchecked Sendable {
    enum Step {
        case answer(Int, String)
        case dropConnection
    }

    private let lock = NSLock()
    private var steps: [Step]
    private(set) var requests: [URLRequest] = []

    init(_ steps: [Step]) { self.steps = steps }

    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let step: Step = lock.withLock {
            requests.append(request)
            return steps.isEmpty ? .answer(500, #"{"error":"no more steps"}"#) : steps.removeFirst()
        }
        switch step {
        case .dropConnection:
            throw URLError(.networkConnectionLost)
        case let .answer(status, body):
            let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "application/json"])!
            return (Data(body.utf8), response)
        }
    }

    var sent: [URLRequest] { lock.withLock { requests } }
}

@Suite struct APIClientTests {
    func client(_ transport: ScriptedTransport, token: String? = "secret-token", cache: ResponseCache? = nil) -> APIClient {
        APIClient(
            baseURL: URL(string: "https://app.example.iq")!,
            tokens: MemoryTokenStore(token),
            clientInfo: ClientInfo(version: "1.0", build: 7),
            cache: cache,
            transport: transport,
            retryDelays: [.zero, .zero, .zero]
        )
    }

    @Test func sendsTheTokenAndSaysWhoItIs() async throws {
        let transport = ScriptedTransport([.answer(200, #"{"version":3,"changedAt":null}"#)])
        let state = try await client(transport).syncState()
        #expect(state.version == 3)
        let request = try #require(transport.sent.first)
        #expect(request.url?.absoluteString == "https://app.example.iq/api/sync")
        #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer secret-token")
        #expect(request.value(forHTTPHeaderField: "X-Folio-Client") == "ios/1.0 (7)")
    }

    @Test func aWriteRetriedAfterADroppedConnectionKeepsItsKey() async throws {
        let transport = ScriptedTransport([.dropConnection, .dropConnection, .answer(201, #"{"id":42}"#)])
        let input = VoucherInput.receipt(date: "2026-12-05", moneyAccountId: 1, amount: 5_000, partyId: 9)
        let created = try await client(transport).recordVoucher(input, idempotencyKey: "ios-test-key-0001")
        #expect(created.id == 42)
        #expect(transport.sent.count == 3)
        #expect(Set(transport.sent.map { $0.value(forHTTPHeaderField: "Idempotency-Key") }) == ["ios-test-key-0001"])
        let body = try #require(transport.sent.first?.httpBody)
        let json = try #require(JSONSerialization.jsonObject(with: body) as? [String: Any])
        #expect(json["type"] as? String == "receipt")
        #expect(json["amount"] as? Int == 5_000)
    }

    @Test func fetchesTheLogoByVersionAndDecodesIt() async throws {
        // A 1×1 PNG, as the server stores it.
        let png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
        let transport = ScriptedTransport([.answer(200, #"{"logo":"\#(png)"}"#), .answer(200, #"{"logo":null}"#)])
        let api = client(transport)
        let data = try #require(try await api.companyLogo(version: "2026-12-08T10:00:00.000Z"))
        #expect(data.prefix(4) == Data([0x89, 0x50, 0x4E, 0x47]))
        #expect(transport.sent.first?.url?.absoluteString == "https://app.example.iq/api/company/logo?v=2026-12-08T10:00:00.000Z")
        #expect(try await api.companyLogo(version: "removed") == nil)
        #expect(Documents.imageData(fromDataURL: "https://example.com/logo.png") == nil)
        #expect(Documents.imageData(fromDataURL: "data:image/png,not-base64") == nil)
    }

    @Test func listsEveryCustomerNotOnlyThoseWhoOwe() async throws {
        let transport = ScriptedTransport([
            .answer(200, #"{"parties":[{"id":1,"kind":"customer","name":"Hawre","phone":null,"archived":false,"balances":{}}]}"#),
            .answer(200, #"{"parties":[]}"#),
        ])
        let api = client(transport)
        let all = try await api.customers().value
        #expect(all.map(\.name) == ["Hawre"], "a new customer with nothing owed is listed")
        #expect(transport.sent[0].url?.query?.contains("withBalance") == false)
        _ = try await api.parties(kind: "customer", owingOnly: true)
        #expect(transport.sent[1].url?.query?.contains("withBalance=1") == true)
    }

    @Test func givesUpAfterTheLastRetry() async {
        let transport = ScriptedTransport([.dropConnection, .dropConnection, .dropConnection, .dropConnection])
        await #expect(throws: APIError.offline) {
            try await client(transport).recordVoucher(.receipt(date: "2026-12-05", moneyAccountId: 1, amount: 1, partyId: 1), idempotencyKey: "ios-test-key-0002")
        }
        #expect(transport.sent.count == 4)
    }

    @Test func readsAreNotRetriedButFallBackToTheLastCopy() async throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("folio-cache-\(UUID().uuidString)")
        let cache = ResponseCache(directory: dir)
        defer { try? FileManager.default.removeItem(at: dir) }
        let body = #"{"rows":[],"count":0}"#
        let online = try await client(ScriptedTransport([.answer(200, body)]), cache: cache).bookings()
        #expect(!online.fromCache)
        let offlineTransport = ScriptedTransport([.dropConnection])
        let offline = try await client(offlineTransport, cache: cache).bookings()
        #expect(offline.fromCache)
        #expect(offline.value.count == 0)
        #expect(offlineTransport.sent.count == 1)
        // Nothing saved for this one.
        await #expect(throws: APIError.offline) { try await client(ScriptedTransport([.dropConnection]), cache: cache).booking(5) }
    }

    @Test func screensOpenOnTheSavedCopyWithoutTheNetwork() async throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("folio-cache-\(UUID().uuidString)")
        let cache = ResponseCache(directory: dir)
        defer { try? FileManager.default.removeItem(at: dir) }
        let api = client(ScriptedTransport([.answer(200, #"{"rows":[],"count":0}"#)]), cache: cache)
        // Nothing saved yet: nil, and the server isn't asked.
        let untouched = ScriptedTransport([])
        #expect(await client(untouched, cache: cache).saved { try await $0.bookings() } == nil)
        #expect(untouched.sent.isEmpty)
        _ = try await api.bookings()
        // Now the copy comes straight from the phone, not marked offline.
        let quiet = ScriptedTransport([])
        let saved = try #require(await client(quiet, cache: cache).saved { try await $0.bookings() })
        #expect(saved.value.count == 0)
        #expect(!saved.fromCache)
        #expect(quiet.sent.isEmpty)
        // A different search was never saved.
        #expect(await client(quiet, cache: cache).saved { try await $0.bookings(search: "Erbil") } == nil)
        // Without a cache (screenshot runs) there is never a saved copy.
        #expect(await client(quiet).saved { try await $0.bookings() } == nil)
        // Reads after it go to the server again.
        let after = ScriptedTransport([.answer(200, #"{"rows":[],"count":0}"#)])
        _ = try await client(after, cache: cache).bookings()
        #expect(after.sent.count == 1)
    }

    @Test func errorsTheAppActsOn() async {
        func failing(_ status: Int, _ body: String) async -> APIError? {
            do { _ = try await client(ScriptedTransport([.answer(status, body)])).me(); return nil } catch { return error as? APIError }
        }
        #expect(await failing(401, #"{"error":"Please sign in."}"#) == .signedOut)
        #expect(await failing(403, #"{"error":"Choose your own password first.","code":"password_change_required"}"#) == .passwordChangeRequired)
        #expect(await failing(402, #"{"error":"Read-only.","code":"read_only"}"#) == .readOnly("Read-only."))
        #expect(await failing(426, #"{"error":"Update.","code":"upgrade_required"}"#) == .upgradeRequired("Update."))
        #expect(await failing(403, #"{"error":"You do not have permission to do that."}"#) == .server(status: 403, message: "You do not have permission to do that.", code: nil))
        #expect(await failing(500, "not json") == .server(status: 500, message: "Request failed (500).", code: nil))
    }

    @Test func aPastedPnrIsReadByTheServerAndAVisaMovesOn() async throws {
        let transport = ScriptedTransport([.answer(200, pnrJSON), .answer(200, #"{"visaStatus":"submitted"}"#)])
        let api = client(transport)
        let p = try await api.readPnr("RP/EBL… 1.ALI/MOHAMMAD MR", date: "2026-12-12")
        #expect(p.locator == "7XQK2L")
        #expect(transport.sent[0].url?.path == "/api/pnr")
        let body = String(data: transport.sent[0].httpBody ?? Data(), encoding: .utf8) ?? ""
        #expect(body.contains(#""date":"2026-12-12""#) && body.contains("ALI\/MOHAMMAD"))
        try await api.setVisaStage(bookingId: 9, "submitted")
        #expect(transport.sent[1].url?.path == "/api/bookings/9/visa")
        #expect(String(data: transport.sent[1].httpBody ?? Data(), encoding: .utf8) == #"{"status":"submitted"}"#)
    }

    @Test func signingInKeepsTheTokenAndSigningOutForgetsIt() async throws {
        let transport = ScriptedTransport([.answer(201, #"{"token":"new-token","expiresAt":"2027-03-05T00:00:00Z"}"#), .answer(200, #"{"ok":true}"#)])
        let api = client(transport, token: nil)
        try await api.signIn(email: "a@b.iq", password: "pw", device: "Test iPhone")
        #expect(api.tokens.load() == "new-token")
        #expect(transport.sent[0].value(forHTTPHeaderField: "Authorization") == nil)
        await api.signOut()
        #expect(api.tokens.load() == nil)
        #expect(transport.sent[1].value(forHTTPHeaderField: "Authorization") == "Bearer new-token")
    }

    @Test func aNewSignInStartsWithNothingSaved() async throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("folio-cache-\(UUID().uuidString)")
        let cache = ResponseCache(directory: dir)
        defer { try? FileManager.default.removeItem(at: dir) }
        let transport = ScriptedTransport([
            .answer(200, #"{"rows":[],"count":0}"#),
            .answer(201, #"{"token":"other-token","expiresAt":"2027-03-05T00:00:00Z"}"#),
        ])
        let api = client(transport, cache: cache)
        _ = try await api.bookings()
        #expect(await api.saved { try await $0.bookings() } != nil)
        try await api.signIn(email: "someone.else@b.iq", password: "pw", device: "Test iPhone")
        #expect(await api.saved { try await $0.bookings() } == nil)
    }

    @Test func theSyncMonitorReportsChangesOnly() async throws {
        let transport = ScriptedTransport([
            .answer(200, #"{"version":5,"changedAt":null}"#),
            .answer(200, #"{"version":5,"changedAt":null}"#),
            .answer(200, #"{"version":6,"changedAt":"2026-12-05T10:00:00Z"}"#),
        ])
        let monitor = SyncMonitor(client: client(transport))
        #expect(await monitor.checkNow()?.changed == false)
        #expect(await monitor.checkNow()?.changed == false)
        let third = await monitor.checkNow()
        #expect(third?.changed == true)
        #expect(third?.state.version == 6)
    }
}
