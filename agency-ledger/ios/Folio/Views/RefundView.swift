import FolioKit
import SwiftUI

/// A refund on a booking: what the supplier gives back, what the customer
/// gets back, and whatever is kept is profit. Sales agents record refunds
/// too, without seeing the cost; the cash goes back through whoever holds it.
struct RefundView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let detail: BookingDetail

    @State private var draft: RefundDraft?
    @State private var boxes: [Account] = []
    @State private var busy = false
    @State private var error: String?
    @State private var key = APIClient.newIdempotencyKey()

    private var handsCash: Bool { model.can("cash.write") }

    var body: some View {
        NavigationStack {
            Group {
                if let draft, let me = model.me { form(draft, me: me) } else { ProgressView() }
            }
            .navigationTitle(model.t("Refund B-{n}", ["n": detail.booking.number]))
            .navigationBarTitleDisplayMode(.inline)
            .scrollDismissesKeyboard(.interactively)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button(model.t("Cancel")) { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(model.t("Save refund")) { Task { await save() } }
                        .disabled(busy || draft?.problem != nil)
                }
            }
        }
        .task { await prepare() }
    }

    private func binding<T>(_ path: WritableKeyPath<RefundDraft, T>, default value: T) -> Binding<T> {
        Binding(get: { draft?[keyPath: path] ?? value }, set: { draft?[keyPath: path] = $0 })
    }

    @ViewBuilder
    private func form(_ d: RefundDraft, me: Me) -> some View {
        let b = detail.booking
        Form {
            Section {
                Text(model.t("For a cancelled trip: enter what the supplier gives back to you and what you give back to the customer. Whatever you keep is your profit."))
                    .font(.folio(13, .regular, model.language))
                    .foregroundStyle(Folio.muted)
            }
            Section {
                if d.hasSupplier {
                    MoneyField(label: model.t("Supplier gives back to you"), text: binding(\.supplierText, default: ""), currency: d.costCurrency,
                               hint: d.leftCost.map { model.t("You paid them {amount}. Take off any penalty they keep.", ["amount": model.money($0, d.costCurrency)]) }
                                   ?? model.t("What the airline or ticketing agent refunds, after their penalty."))
                }
                MoneyField(label: model.t("Give back to the customer"), text: binding(\.customerText, default: ""), currency: d.priceCurrency,
                           hint: model.t("Most you can give back: {amount}", ["amount": model.money(d.leftPrice, b.priceCurrency)]))
            }
            if d.customerAmount > 0 {
                Section {
                    if handsCash {
                        Toggle(model.t("Hand the customer their {amount} now", ["amount": model.money(d.customerAmount, d.priceCurrency)]),
                               isOn: binding(\.payBack, default: false))
                            .disabled(boxes.isEmpty)
                        if boxes.isEmpty {
                            Text(model.t("No cash box holds {currency}. Record the refund, then pay them from Cash & bank.", ["currency": d.priceCurrency.rawValue]))
                                .font(.folio(12, .regular, model.language)).foregroundStyle(Folio.muted)
                        } else if d.payBack {
                            Picker(model.t("Pay from"), selection: binding(\.payFrom, default: nil)) {
                                ForEach(boxes) { a in Text(model.accountName(a.name)).tag(Optional(a.id)) }
                            }
                        }
                    } else {
                        Text(model.t("The accountant hands the money back to the customer. It waits on the accountant’s home screen until it is paid."))
                            .font(.folio(13, .regular, model.language)).foregroundStyle(Folio.muted)
                    }
                }
            }
            Section {
                DatePicker(model.t("Date"), selection: ISODay.binding(binding(\.date, default: me.today)), displayedComponents: .date)
                VStack(alignment: .leading, spacing: 4) {
                    FieldLabel(text: model.t("Reason"))
                    TextField(model.t("e.g. trip cancelled, airline penalty $40"), text: binding(\.note, default: ""))
                }
            }
            if let kept = d.kept(base: me.company.baseCurrency), kept.value != 0 {
                Section {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(kept.value > 0
                             ? model.t("You keep {amount} from this refund.", ["amount": model.money(kept.value, kept.currency)])
                             : model.t("This refund costs you {amount}: you give back more than the supplier returns.", ["amount": model.money(-kept.value, kept.currency)]))
                            .font(.folio(14, .semibold, model.language))
                            .foregroundStyle(kept.value < 0 ? Folio.overdue : Folio.paid)
                        if let after = d.profitAfter(base: me.company.baseCurrency) {
                            Text(model.t("After this refund your profit on the booking is {amount}.", ["amount": model.money(after.value, after.currency, sign: true)]))
                                .font(.folio(13, .regular, model.language))
                        }
                    }
                }
            }
            if let error { Section { ErrorNote(message: error) } }
        }
    }

    private func prepare() async {
        guard draft == nil, let me = model.me else { return }
        var d = RefundDraft(booking: detail, today: me.today, todayRates: me.rates, handsCash: handsCash)
        if handsCash {
            boxes = ((try? await model.client.moneyAccounts()) ?? []).filter { $0.currency == detail.booking.priceCurrency }
            d.payFrom = boxes.first?.id
            if boxes.isEmpty { d.payBack = false }
        }
        draft = d
    }

    private func save() async {
        guard let draft else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            try await model.client.refund(bookingId: detail.booking.id, draft.input(handsCash: handsCash), idempotencyKey: key)
            model.changedHere()
            model.saved(model.t("Refund recorded"))
            dismiss()
        } catch {
            self.error = model.handle(error)
            key = model.keyAfter(error, key)
        }
    }
}
