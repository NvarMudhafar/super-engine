import FolioKit
import SwiftUI

/// "Customer paid" for one booking: how much, into which cash box.
///
/// The form keeps one Idempotency-Key from opening to closing, so pressing
/// Save twice, or the app retrying on a bad connection, records the payment
/// once. The website shows it within seconds.
struct CustomerPaidView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let detail: BookingDetail

    @State private var amount = ""
    @State private var accounts: [Account] = []
    @State private var accountId: Int?
    @State private var note = ""
    @State private var busy = false
    @State private var error: String?
    @State private var key = APIClient.newIdempotencyKey()

    private var currency: Currency { detail.booking.priceCurrency }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text("B-\(detail.booking.number) · \(detail.customer.name)")
                        .font(.folio(15, .semibold, model.language))
                    DetailRow(label: model.t("Left to pay"), value: model.money(detail.left, currency), valueColor: Folio.collect)
                }
                Section(model.t("Amount")) {
                    HStack {
                        TextField("0", text: $amount)
                            .keyboardType(.decimalPad)
                            .font(.amount(20))
                            .environment(\.layoutDirection, .leftToRight)
                        Text(currency.rawValue).foregroundStyle(Folio.muted)
                    }
                }
                Section(model.t("Into")) {
                    Picker(model.t("Cash box or account"), selection: $accountId) {
                        ForEach(accounts) { a in Text(model.t(a.name)).tag(Optional(a.id)) }
                    }
                    if accounts.isEmpty {
                        Text(model.t("No cash box or account in {currency} yet. Add one on the website under Settings.", ["currency": currency.rawValue]))
                            .font(.folio(13, .regular, model.language))
                            .foregroundStyle(Folio.muted)
                    }
                }
                Section(model.t("Note")) {
                    TextField("", text: $note)
                }
                if let error {
                    Section { ErrorNote(message: error) }
                }
            }
            .navigationTitle(model.t("Customer paid"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(model.t("Cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(model.t("Save")) { Task { await save() } }
                        .disabled(busy || accountId == nil || MoneyFormat.parse(amount) == nil)
                }
            }
            .task { await prepare() }
        }
    }

    private func prepare() async {
        let left = detail.left
        amount = MoneyFormat.string(left, currency).filter { "0123456789.".contains($0) }
        do {
            // Same-currency cash boxes only, for now: paying a dollar booking in
            // dinars (with a rate) is done on the website.
            accounts = try await model.client.moneyAccounts().filter { $0.currency == currency }
            accountId = accounts.first?.id
        } catch {
            self.error = model.handle(error)
        }
    }

    private func save() async {
        guard let accountId, let minor = MoneyFormat.parse(amount), minor > 0, let me = model.me else { return }
        busy = true
        error = nil
        defer { busy = false }
        let input = ReceiptInput(date: me.today, moneyAccountId: accountId, amount: minor, partyId: detail.customer.id,
                                 bookingId: detail.booking.id, memo: note.isEmpty ? nil : note)
        do {
            try await model.client.recordReceipt(input, idempotencyKey: key)
            model.changedHere()
            dismiss()
        } catch {
            self.error = model.handle(error)
        }
    }
}
