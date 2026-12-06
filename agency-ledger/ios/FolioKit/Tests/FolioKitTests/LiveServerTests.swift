import Foundation
import Testing
@testable import FolioKit

/// Against a real Folio server, when one is given:
///
///   FOLIO_TEST_URL=http://localhost:3000 FOLIO_TEST_EMAIL=demo@agencyledger.test \
///   FOLIO_TEST_PASSWORD=demo-password swift test
///
/// (`npm run seed-demo` makes that account.) Skipped otherwise.
// One at a time: each checks the change counter moves by exactly its own writes.
@Suite(.serialized, .enabled(if: ProcessInfo.processInfo.environment["FOLIO_TEST_URL"] != nil))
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
        let input = VoucherInput.receipt(date: me.today, moneyAccountId: cash.id, amount: 100, partyId: detail.booking.customerId,
                                 bookingId: detail.booking.id, memo: "FolioKit live test")
        let key = APIClient.newIdempotencyKey()
        let first = try await api.recordVoucher(input, idempotencyKey: key)
        let again = try await api.recordVoucher(input, idempotencyKey: key)
        #expect(first.id == again.id)
        #expect(try await api.syncState().version == before + 1)
        let after = try await api.booking(detail.booking.id).value
        #expect(after.vouchers.filter { $0.id == first.id }.count == 1)

        await api.signOut()
        await #expect(throws: APIError.signedOut) { try await api.me() }
    }

    /// Every call the app's screens make, against the real server: what it
    /// sends is accepted, and everything it gets back decodes.
    @Test func everyScreensCalls() async throws {
        let api = client()
        try await api.signIn(email: env["FOLIO_TEST_EMAIL"] ?? "", password: env["FOLIO_TEST_PASSWORD"] ?? "", device: "FolioKit screens test")
        let me = try await api.me()
        let company = me.company
        #expect(me.rates["IQD"] != nil, "today's rates come with who you are")
        #expect(try await api.publicConfig().push != nil)

        // People
        let customers = try await api.parties(kind: "customer").value
        #expect(customers.contains { !$0.balances.isEmpty }, "balances come with the list")
        let suppliers = try await api.parties(kind: "supplier").value
        let supplier = try #require(suppliers.first)
        #expect(try await api.staff().contains { $0.id == me.user.id })
        let name = "FolioKit Customer \(UUID().uuidString.prefix(6))" // a new one each run
        let customerId = try await api.createParty(NewParty(kind: "customer", name: name, phone: "0750 000 0000")).id
        let customer = try await api.party(customerId).value
        #expect(customer.name == name && customer.balances.isEmpty)

        // Money accounts
        let boxes = try await api.moneyAccounts()
        let usdBox = try #require(boxes.first { $0.currency == .USD })
        let iqdBox = try #require(boxes.first { $0.currency == .IQD })
        #expect(usdBox.balance != nil, "owners see what is in each box")
        let rent = try #require(try await api.expenseAccounts().first)

        // A new booking, then a change to it
        var draft = BookingDraft.new(today: me.today, company: company, userId: me.user.id)
        draft.customer = PartyRef(id: customerId, name: customer.name)
        draft.supplier = PartyRef(id: supplier.id, name: supplier.name)
        draft.description = "EBL → IST"
        draft.passengers = "Aram Ali"
        draft.priceText = "450"
        draft.costText = "400"
        let bookingId = try await api.saveBooking(try #require(draft.input(today: me.rates, enabled: company.currencies)), idempotencyKey: APIClient.newIdempotencyKey())
        var detail = try await api.booking(bookingId).value
        #expect(detail.booking.price == 45_000 && detail.booking.cost == 40_000)
        #expect(detail.booking.rates?["IQD"] == me.rates["IQD"], "the sale's rate is recorded")
        var edit = BookingDraft.editing(detail)
        edit.priceText = "460"
        try await api.saveBooking(try #require(edit.input(today: me.rates, enabled: company.currencies)), id: bookingId, idempotencyKey: APIClient.newIdempotencyKey())
        detail = try await api.booking(bookingId).value
        #expect(detail.booking.price == 46_000)

        // The customer pays in dinars for a dollar booking
        var pay = PaymentDraft(kind: .customerPaid, accountCurrency: .IQD, appliedCurrency: .USD, today: me.rates, agreed: detail.booking.rates)
        pay.setAmount(amountFieldText(Exchange.convert(46_000, from: .USD, to: .IQD, major: .USD, rate: pay.pair.rate), .IQD))
        #expect(pay.applied == 46_000)
        let receiptId = try await api.recordVoucher(try #require(pay.input(date: me.today, moneyAccountId: iqdBox.id, partyId: customerId, bookingId: bookingId)), idempotencyKey: APIClient.newIdempotencyKey()).id
        detail = try await api.booking(bookingId).value
        #expect(detail.received == 46_000 && detail.left == 0)

        // A refund, handed back on the spot
        var refund = RefundDraft(booking: detail, today: me.today, todayRates: me.rates, handsCash: true)
        refund.supplierText = "360"
        refund.customerText = "350"
        refund.note = "trip cancelled"
        refund.payFrom = usdBox.id
        #expect(refund.payBack)
        let refunded = try await api.refund(bookingId: bookingId, refund.input(handsCash: true), idempotencyKey: APIClient.newIdempotencyKey())
        #expect(refunded.voucherId != nil)
        detail = try await api.booking(bookingId).value
        #expect(detail.refunds.count == 1 && detail.booking.refundedPrice == 35_000)
        #expect(detail.received == 11_000, "what they paid, less what they got back")

        // Pay the supplier, pay the rent
        var supplierPay = PaymentDraft(kind: .paySupplier, accountCurrency: .USD, appliedCurrency: .USD, today: me.rates)
        supplierPay.setAmount("40")
        try await api.recordVoucher(try #require(supplierPay.input(date: me.today, moneyAccountId: usdBox.id, partyId: supplier.id)), idempotencyKey: APIClient.newIdempotencyKey())
        let expense = VoucherInput.expense(date: me.today, moneyAccountId: usdBox.id, amount: 1_000, expenseAccountId: rent.id, memo: "FolioKit test")
        try await api.recordVoucher(expense, idempotencyKey: APIClient.newIdempotencyKey())
        let recent = try await api.vouchers(limit: 10).value
        #expect(recent.rows.contains { $0.type == "expense" } && recent.rows.contains { $0.type == "payment" })

        // Documents from real answers
        let receipt = try await api.voucher(receiptId)
        let receiptDoc = Documents.voucher(receipt, company: company, .load(.ckb))
        #expect(receiptDoc.fileName == receipt.ref)
        _ = Documents.invoice(detail, company: company, .load(.en))
        let statement = try await api.statement(partyId: customerId, from: ReportPeriod.thisYear.range(today: me.today).from, to: me.today).value
        #expect(statement.sections.first?.currency == .USD)
        #expect(Documents.statement(statement, company: company, .load(.en)).total != nil)

        // Reports
        let (from, to) = ReportPeriod.thisMonth.range(today: me.today)
        let profit = try await api.profitReport(from: from, to: to).value
        #expect(profit.baseCurrency == company.baseCurrency)
        let sales = try await api.salesByService(from: from, to: to).value
        #expect(sales.rows.contains { $0.label == "flight" || $0.label == "Flight" || $0.bookings > 0 })

        // Notifications on and off for this sign-in
        try await api.registerPush(token: String(repeating: "ab", count: 32), sandbox: true, language: .ckb)
        try await api.unregisterPush()

        // Entered by mistake: deleted, and gone from the list
        try await api.deleteBooking(bookingId, reason: "FolioKit test", idempotencyKey: APIClient.newIdempotencyKey())
        #expect(try await api.booking(bookingId).value.booking.isActive == false)
        await api.signOut()
    }

    @Test func wrongPasswordIsAPlainError() async {
        await #expect(throws: APIError.server(status: 401, message: "Email or password is incorrect.", code: nil)) {
            try await client().signIn(email: env["FOLIO_TEST_EMAIL"] ?? "", password: "not the password", device: "x")
        }
    }
}
