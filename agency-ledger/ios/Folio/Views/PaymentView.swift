import FolioKit
import SwiftUI

/// "Customer paid" or "Pay a supplier": how much, from or into which cash
/// box, and which balance it settles. Dinars can pay off a dollar balance at
/// a rate people can change, as on the website.
///
/// The form keeps one Idempotency-Key until it saves, so pressing Save twice,
/// or the app retrying on a bad connection, records the money once. The
/// website shows it within seconds.
struct PaymentView: View {
    struct Preset {
        var party: PartyRef?
        var booking: (id: Int, ref: String, left: Int)?
        var currency: Currency?
        /// What is still owed on the booking in each currency: paid one at a time.
        var dues: [BookingDetail.Due] = []
        /// The rates the booking was sold at.
        var rates: Rates?
    }

    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let kind: PaymentDraft.Kind
    var preset = Preset()

    @State private var party: PartyRef?
    @State private var partyDetail: PartyDetail?
    @State private var accounts: [Account] = []
    @State private var accountId: Int?
    @State private var draft: PaymentDraft?
    @State private var date = ""
    @State private var reference = ""
    @State private var note = ""
    @State private var accountTouched = false
    @State private var appliedTouched = false
    @State private var busy = false
    @State private var error: String?
    @State private var key = APIClient.newIdempotencyKey()
    @State private var saved: VoucherRow?
    /// Which of the booking's currencies is being paid, when it is owed in more than one.
    @State private var due: BookingDetail.Due?

    private var settling: Currency? { due?.currency ?? preset.currency }
    private var leftToPay: Int? { due?.left ?? preset.booking?.left }

    private var customerSide: Bool { kind == .customerPaid }
    private var account: Account? { accounts.first { $0.id == accountId } }

    var body: some View {
        NavigationStack {
            Group {
                if let saved {
                    done(saved)
                } else if let me = model.me {
                    form(me)
                }
            }
            .navigationTitle(model.t(customerSide ? "Customer paid" : "Pay a supplier"))
            .navigationBarTitleDisplayMode(.inline)
            .scrollDismissesKeyboard(.interactively)
            .toolbar {
                if saved == nil {
                    ToolbarItem(placement: .cancellationAction) { Button(model.t("Cancel")) { dismiss() } }
                    ToolbarItem(placement: .confirmationAction) {
                        Button(model.t("Save")) { Task { await save() } }
                            .disabled(busy || party == nil || accountId == nil || draft?.amount == nil)
                    }
                }
            }
        }
        .task { await prepare() }
        .onChange(of: party) { _, p in Task { await loadParty(p) } }
    }

    @ViewBuilder
    private func form(_ me: Me) -> some View {
        Form {
            Section {
                if let booking = preset.booking, let p = preset.party {
                    Text(verbatim: "\(booking.ref) · \(p.name)").font(.folio(15, .semibold, model.language))
                    if preset.dues.count > 1 {
                        VStack(alignment: .leading, spacing: 6) {
                            FieldLabel(text: model.t("Which part are they paying?"))
                            Picker(model.t("Which part are they paying?"), selection: Binding(get: { due ?? preset.dues.first }, set: { d in
                                due = d
                                start(me)
                            })) {
                                ForEach(preset.dues, id: \.currency) { d in
                                    Text(model.money(d.left, d.currency)).tag(Optional(d))
                                }
                            }
                            .pickerStyle(.segmented)
                        }
                    } else {
                        DetailRow(label: model.t("Left to pay"), value: model.money(leftToPay ?? booking.left, settling ?? me.company.baseCurrency), valueColor: Folio.collect)
                    }
                } else if preset.party != nil {
                    Text(party?.name ?? "").font(.folio(15, .semibold, model.language))
                } else {
                    PartyField(kind: customerSide ? "customer" : "supplier",
                               label: model.t(customerSide ? "Who paid?" : "Who are you paying?"), value: $party)
                }
                if let partyDetail {
                    Text(model.t(customerSide ? "They owe you: {amount}" : "You owe them: {amount}",
                                 ["amount": model.balances(partyDetail.balances, empty: model.t("nothing"))]))
                        .font(.folio(13, .regular, model.language))
                        .foregroundStyle(Folio.muted)
                }
            }

            Section {
                Picker(model.t(customerSide ? "Paid into" : "Paid from"), selection: Binding(get: { accountId }, set: { id in
                    accountId = id
                    accountTouched = true
                    if let c = accounts.first(where: { $0.id == id })?.currency { draft?.setAccountCurrency(c) }
                })) {
                    ForEach(accounts) { a in
                        Text(model.boxName(a)).tag(Optional(a.id))
                    }
                }
                if let draft {
                    MoneyField(label: model.t("Amount"), text: Binding(get: { draft.amountText }, set: { self.draft?.setAmount($0) }),
                               currency: draft.accountCurrency)
                }
            }

            if let draft, let owedIn = owedCurrencies(me), draft.isCrossCurrency || owedIn.count > 1 {
                crossCurrency(draft, me: me)
            }

            Section {
                DatePicker(model.t("Date"), selection: ISODay.binding($date), displayedComponents: .date)
                TextField(model.t("Reference"), text: $reference)
                Text(model.t("FIB, transfer or cheque number")).font(.folio(12, .regular, model.language)).foregroundStyle(Folio.muted)
                TextField(model.t("Note"), text: $note)
            }

            if let error { Section { ErrorNote(message: error) } }
        }
    }

    /// The currencies a balance can be settled in.
    private func owedCurrencies(_ me: Me) -> [Currency]? {
        let owed = (partyDetail?.balances ?? [:]).filter { $0.value != 0 }.map { Currency($0.key) }
        return owed.isEmpty ? [] : owed
    }

    @ViewBuilder
    private func crossCurrency(_ d: PaymentDraft, me: Me) -> some View {
        Section {
            Picker(model.t(customerSide ? "Take it off what they owe in" : "Take it off what you owe in"),
                   selection: Binding(get: { d.appliedCurrency }, set: { c in
                       appliedTouched = true
                       draft?.setAppliedCurrency(c)
                   })) {
                // Just the code: the balance in each is shown above ("They owe you: …").
                ForEach(me.company.currencies, id: \.self) { c in Text(c.rawValue).tag(c) }
            }
            if d.isCrossCurrency {
                let p = d.pair
                VStack(alignment: .leading, spacing: 4) {
                    FieldLabel(text: model.t("Exchange rate: 1 {currency} =", ["currency": p.major.rawValue]))
                    HStack {
                        TextField("", text: Binding(get: { d.rateText }, set: { self.draft?.setRate($0) }))
                            .keyboardType(.decimalPad)
                            .font(.amount(18))
                        Text(p.minor.rawValue).foregroundStyle(Folio.muted)
                    }
                    .environment(\.layoutDirection, .leftToRight)
                    Text(rateHint(d, me: me)).font(.folio(12, .regular, model.language)).foregroundStyle(Folio.muted)
                }
                MoneyField(label: model.t("That pays off ({currency})", ["currency": d.appliedCurrency.rawValue]),
                           text: Binding(get: { d.appliedText }, set: { self.draft?.setApplied($0) }),
                           currency: d.appliedCurrency)
                if let amount = d.amount, let applied = d.applied {
                    Text(model.t(customerSide ? "{from} pays off {to} of what they owe." : "{from} pays off {to} of what you owe.",
                                 ["from": model.money(amount, d.accountCurrency), "to": model.money(applied, d.appliedCurrency)]))
                        .font(.folio(13, .medium, model.language))
                }
            }
        }
    }

    private func rateHint(_ d: PaymentDraft, me: Me) -> String {
        let today = Exchange.pair(d.accountCurrency, d.appliedCurrency, rates: me.rates)
        let agreed = [d.accountCurrency, d.appliedCurrency].contains { $0 != .USD && preset.rates?[$0.rawValue] != nil }
        return agreed
            ? model.t("Rate agreed when this was sold: {rate} {currency}. Today's: {today}.",
                      ["rate": Exchange.rateText(d.todaysRate), "currency": d.pair.minor.rawValue, "today": Exchange.rateText(today.rate)])
            : model.t("Today's rate: {rate} {currency}. Change it if you agreed another.",
                      ["rate": Exchange.rateText(today.rate), "currency": today.minor.rawValue])
    }

    @ViewBuilder
    private func done(_ v: VoucherRow) -> some View {
        List {
            SavedNote(text: model.t(customerSide ? "{amount} received into {account}." : "{amount} paid from {account}.",
                                    ["amount": model.money(v.amount, v.currency), "account": model.accountName(v.moneyAccountName)]))
                .listRowSeparator(.hidden)
            if let me = model.me {
                ShareDocumentButton(title: model.t(customerSide ? "Share receipt" : "Share voucher")) {
                    Documents.voucher(v, company: me.company, model.localizer)
                }
            }
            Button(model.t("Done")) { dismiss() }.font(.folio(16, .semibold, model.language))
        }
        .navigationTitle(model.t("{ref} saved", ["ref": v.ref]))
    }

    private func prepare() async {
        guard draft == nil, let me = model.me else { return }
        date = me.today
        party = preset.party
        do {
            accounts = try await model.client.moneyAccounts()
        } catch {
            self.error = model.handle(error)
        }
        start(me)
    }

    /// The amount, the cash box and the rate for what is being paid.
    private func start(_ me: Me) {
        // A cash box in the currency being settled, to start with.
        let want = settling ?? me.company.baseCurrency
        let box = accounts.first { $0.currency == want } ?? accounts.first
        accountId = box?.id
        appliedTouched = settling != nil
        var d = PaymentDraft(kind: kind, accountCurrency: box?.currency ?? want, appliedCurrency: want, today: me.rates, agreed: preset.rates)
        if let left = leftToPay, left > 0, box?.currency == want { d.setAmount(amountFieldText(left, want)) }
        // Screenshots: a dollar booking paid in dinars.
        if model.shot == "pay", want != .IQD, let left = leftToPay, left > 0,
           let dinars = accounts.first(where: { $0.currency == .IQD }) {
            accountId = dinars.id
            accountTouched = true
            d.setAccountCurrency(.IQD)
            d.setAmount(amountFieldText(Exchange.convert(left, from: want, to: .IQD, major: d.pair.major, rate: d.pair.rate), .IQD))
        }
        draft = d
    }

    /// Their balance, and the currency they owe in when there's only one.
    private func loadParty(_ p: PartyRef?) async {
        guard let p else {
            partyDetail = nil
            return
        }
        partyDetail = try? await model.client.party(p.id).value
        let owed = (partyDetail?.balances ?? [:]).filter { $0.value > 0 }
        guard owed.count == 1, !appliedTouched, let c = owed.keys.first.map(Currency.init(rawValue:)) else { return }
        draft?.setAppliedCurrency(c)
        if !accountTouched, let box = accounts.first(where: { $0.currency == c }) {
            accountId = box.id
            draft?.setAccountCurrency(c)
        }
    }

    private func save() async {
        guard let draft, let party, let accountId else { return }
        guard let input = draft.input(date: date, moneyAccountId: accountId, partyId: party.id, bookingId: preset.booking?.id,
                                      reference: reference, memo: note) else {
            error = model.t("Enter an amount.")
            return
        }
        busy = true
        error = nil
        defer { busy = false }
        do {
            let created = try await model.client.recordVoucher(input, idempotencyKey: key)
            model.changedHere()
            model.saved(model.t("Saved"))
            saved = try? await model.client.voucher(created.id)
            if saved == nil { dismiss() }
        } catch {
            self.error = model.handle(error)
            key = model.keyAfter(error, key)
        }
    }
}
